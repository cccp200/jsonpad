using Api;
using Azure.Identity;
using Azure.Storage.Blobs;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton(sp =>
{
    var config = sp.GetRequiredService<IConfiguration>();
    var connectionString = config["Storage:ConnectionString"];
    if (!string.IsNullOrEmpty(connectionString))
    {
        return new BlobServiceClient(connectionString);
    }

    var accountUri = config["Storage:AccountUri"]
        ?? throw new InvalidOperationException("Storage:AccountUri or Storage:ConnectionString must be configured.");
    return new BlobServiceClient(new Uri(accountUri), new DefaultAzureCredential());
});
builder.Services.AddSingleton<BlobDocumentStore>();

if (builder.Environment.IsDevelopment())
{
    builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
        policy.WithOrigins("http://localhost:5173").AllowAnyHeader().AllowAnyMethod()));
}

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseCors();
}

var api = app.MapGroup("/api/documents");

api.MapGet("/", async (BlobDocumentStore store) => Results.Ok(await store.ListAsync()));

api.MapGet("/{id}", async (string id, BlobDocumentStore store) =>
{
    try
    {
        return Results.Ok(await store.GetAsync(id));
    }
    catch (DocumentNotFoundException)
    {
        return Results.NotFound();
    }
});

api.MapPost("/", async (CreateDocumentRequest request, BlobDocumentStore store) =>
{
    if (string.IsNullOrWhiteSpace(request.Name))
    {
        return Results.BadRequest("Name is required.");
    }
    if (!BlobDocumentStore.IsValidJson(request.Content))
    {
        return Results.BadRequest("Content is not valid JSON.");
    }

    var created = await store.CreateAsync(request.Name, request.Content);
    return Results.Created($"/api/documents/{created.Id}", created);
});

api.MapPut("/{id}", async (string id, UpdateDocumentRequest request, BlobDocumentStore store) =>
{
    if (!BlobDocumentStore.IsValidJson(request.Content))
    {
        return Results.BadRequest("Content is not valid JSON.");
    }

    try
    {
        return Results.Ok(await store.UpdateAsync(id, request.Name, request.Content));
    }
    catch (DocumentNotFoundException)
    {
        return Results.NotFound();
    }
});

api.MapDelete("/{id}", async (string id, BlobDocumentStore store) =>
{
    try
    {
        await store.DeleteAsync(id);
        return Results.NoContent();
    }
    catch (DocumentNotFoundException)
    {
        return Results.NotFound();
    }
});

app.UseDefaultFiles();
app.UseStaticFiles();
app.MapFallbackToFile("index.html");

app.Run();

record CreateDocumentRequest(string Name, string Content);
record UpdateDocumentRequest(string? Name, string Content);
