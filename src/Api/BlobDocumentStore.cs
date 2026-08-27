using System.Text.Json;
using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;

namespace Api;

public record DocumentSummary(string Id, string Name, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public record Document(string Id, string Name, string Content, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

public class DocumentNotFoundException(string id) : Exception($"Document '{id}' was not found.");

public class BlobDocumentStore
{
    private readonly BlobContainerClient _container;

    public BlobDocumentStore(BlobServiceClient blobServiceClient, IConfiguration configuration)
    {
        var containerName = configuration["Storage:ContainerName"] ?? "documents";
        _container = blobServiceClient.GetBlobContainerClient(containerName);
        _container.CreateIfNotExists();
    }

    public static bool IsValidJson(string content)
    {
        try
        {
            using var _ = JsonDocument.Parse(content);
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    public async Task<IReadOnlyList<DocumentSummary>> ListAsync()
    {
        var summaries = new List<DocumentSummary>();
        await foreach (var blob in _container.GetBlobsAsync(BlobTraits.Metadata, BlobStates.None, null, CancellationToken.None))
        {
            summaries.Add(ToSummary(blob.Name, blob.Metadata));
        }
        return summaries.OrderByDescending(d => d.UpdatedAt).ToList();
    }

    public async Task<Document> GetAsync(string id)
    {
        var blobClient = _container.GetBlobClient(BlobName(id));
        try
        {
            var download = await blobClient.DownloadContentAsync();
            var properties = await blobClient.GetPropertiesAsync();
            var metadata = properties.Value.Metadata;
            return new Document(
                id,
                GetOrDefault(metadata, "name", id),
                download.Value.Content.ToString(),
                ParseTimestamp(metadata, "createdAt"),
                ParseTimestamp(metadata, "updatedAt"));
        }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            throw new DocumentNotFoundException(id);
        }
    }

    public async Task<DocumentSummary> CreateAsync(string name, string content)
    {
        var id = Guid.NewGuid().ToString();
        var now = DateTimeOffset.UtcNow;
        var blobClient = _container.GetBlobClient(BlobName(id));

        using var stream = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(content));
        await blobClient.UploadAsync(stream, new BlobUploadOptions
        {
            HttpHeaders = new BlobHttpHeaders { ContentType = "application/json" },
            Metadata = new Dictionary<string, string>
            {
                ["name"] = name,
                ["createdAt"] = now.ToString("O"),
                ["updatedAt"] = now.ToString("O"),
            },
        });

        return new DocumentSummary(id, name, now, now);
    }

    public async Task<DocumentSummary> UpdateAsync(string id, string? name, string content)
    {
        var blobClient = _container.GetBlobClient(BlobName(id));
        BlobProperties existingProperties;
        try
        {
            existingProperties = await blobClient.GetPropertiesAsync();
        }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            throw new DocumentNotFoundException(id);
        }

        var metadata = existingProperties.Metadata;
        var now = DateTimeOffset.UtcNow;
        var resolvedName = name ?? GetOrDefault(metadata, "name", id);
        var createdAt = ParseTimestamp(metadata, "createdAt");

        using var stream = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(content));
        await blobClient.UploadAsync(stream, overwrite: true);
        await blobClient.SetHttpHeadersAsync(new BlobHttpHeaders { ContentType = "application/json" });
        await blobClient.SetMetadataAsync(new Dictionary<string, string>
        {
            ["name"] = resolvedName,
            ["createdAt"] = createdAt.ToString("O"),
            ["updatedAt"] = now.ToString("O"),
        });

        return new DocumentSummary(id, resolvedName, createdAt, now);
    }

    public async Task DeleteAsync(string id)
    {
        var blobClient = _container.GetBlobClient(BlobName(id));
        var deleted = await blobClient.DeleteIfExistsAsync();
        if (!deleted.Value)
        {
            throw new DocumentNotFoundException(id);
        }
    }

    private static string BlobName(string id) => $"{id}.json";

    private static string GetOrDefault(IDictionary<string, string> metadata, string key, string fallback) =>
        metadata.TryGetValue(key, out var value) ? value : fallback;

    private static DocumentSummary ToSummary(string blobName, IDictionary<string, string> metadata)
    {
        var id = Path.GetFileNameWithoutExtension(blobName);
        return new DocumentSummary(
            id,
            GetOrDefault(metadata, "name", id),
            ParseTimestamp(metadata, "createdAt"),
            ParseTimestamp(metadata, "updatedAt"));
    }

    private static DateTimeOffset ParseTimestamp(IDictionary<string, string> metadata, string key) =>
        metadata.TryGetValue(key, out var value) && DateTimeOffset.TryParse(value, out var parsed)
            ? parsed
            : DateTimeOffset.MinValue;
}
