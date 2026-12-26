using System.Net;
using System.Reflection;
using System.Text.Json.Nodes;

using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

using ModelContextProtocol.Client;
using ModelContextProtocol.Server;

using Xunit;

namespace Hlibz.McpDocs.AspNetCore.Tests;

/// <summary>Where the page can be mapped, and a server that changes or is flooded while it runs.</summary>
public class HostingTests
{
    internal static async Task<WebApplication> StartAsync(Action<WebApplication> map, Action<McpServerOptions>? server = null, List<string>? log = null,
        string environment = "Production")
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders();
        if (log is not null)
        {
            builder.Logging.AddProvider(new ListLogger(log));
        }

        builder.Services.AddAuthentication();
        builder.Services.AddAuthorization();
        builder.Services.AddMcpServer(o => server?.Invoke(o)).WithHttpTransport();
        WebApplication app = builder.Build();
        map(app);
        await app.StartAsync(TestContext.Current.CancellationToken);
        return app;
    }

    [Theory]
    [InlineData("/internal/mcp-docs", "/internal/mcp-docs/")]
    [InlineData("/internal/mcp-docs?a=1", "/internal/mcp-docs/?a=1")]
    [InlineData("/acme%20inc/docs", "/acme%20inc/docs/")]
    public async Task The_page_works_inside_a_group_and_under_a_route_parameter(string path, string page)
    {
        await using WebApplication app = await StartAsync(a =>
        {
            a.MapMcp("/mcp");
            a.MapGroup("/internal").MapMcpDocs("/mcp-docs");
            a.MapMcpDocs("/{tenant}/docs");
        });
        HttpClient http = app.GetTestClient();

        HttpResponseMessage redirect = await http.GetAsync(path, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Redirect, redirect.StatusCode);
        Assert.Equal(page, redirect.Headers.Location!.OriginalString);
        Assert.Equal(HttpStatusCode.OK, (await http.GetAsync(page, TestContext.Current.CancellationToken)).StatusCode);

        string root = page.Split('?')[0];
        string llms = await http.GetStringAsync(root + "llms.txt", TestContext.Current.CancellationToken);
        Assert.Contains($"(http://localhost{root}catalog.md)", llms);
        // Routing ignores a trailing slash; the links must not pick it up.
        Assert.Equal(llms, await http.GetStringAsync(root + "llms.txt/", TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task The_no_slash_redirect_never_leaves_the_site()
    {
        await using WebApplication app = await StartAsync(a => { a.MapMcp("/mcp"); a.MapMcpDocs("/{a}/{b}"); });
        HttpResponseMessage res = await app.GetTestClient().GetAsync("http://localhost//evil.example/x", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task The_open_page_warning_finds_a_page_mapped_inside_a_group(bool protect, bool warns)
    {
        List<string> log = [];
        await using WebApplication app = await StartAsync(a =>
        {
            a.MapMcp("/mcp").RequireAuthorization();
            MapPage(a, protect);
            // A neighbour that only shares the prefix says nothing about the docs page.
            a.MapGet("/internal/mcp-docs-other", () => "").RequireAuthorization();
        }, log: log);
        Assert.Equal(warns, log.Any(l => l.Contains("docs page at '/internal/mcp-docs'", StringComparison.Ordinal)));

        static void MapPage(WebApplication a, bool protect)
        {
            Microsoft.AspNetCore.Routing.RouteGroupBuilder page = a.MapGroup("/internal").MapMcpDocs("/mcp-docs");
            if (protect)
            {
                page.RequireAuthorization();
            }
        }
    }

    [Fact]
    public async Task Tools_added_and_removed_while_the_server_runs_follow_tools_list()
    {
        static McpServerTool Tool(string name) => McpServerTool.Create(() => "ok", new() { Name = name });
        McpServerTool first = Tool("first");
        McpServerPrimitiveCollection<McpServerTool> tools = [first];
        await using WebApplication app = await StartAsync(a => { a.MapMcp("/mcp"); a.MapMcpDocs(); }, o => o.ToolCollection = tools);
        HttpClient http = app.GetTestClient();

        async Task<string[]> Page() => JsonNode.Parse(await http.GetStringAsync("/mcp-docs/catalog.json", TestContext.Current.CancellationToken))!["tools"]!.AsArray()
            .Select(t => (string)t!["definition"]!["name"]!).ToArray();
        async Task<string[]> Server()
        {
            await using McpClient mcp = await McpClient.CreateAsync(
                new HttpClientTransport(new() { Endpoint = new Uri("http://localhost/mcp") }, app.GetTestClient(), ownsHttpClient: true),
                cancellationToken: TestContext.Current.CancellationToken);
            return (await mcp.ListToolsAsync(cancellationToken: TestContext.Current.CancellationToken)).Select(t => t.Name).Order(StringComparer.Ordinal).ToArray();
        }

        Assert.Equal(["first"], await Page());
        tools.Add(Tool("later"));
        Assert.Equal(["first", "later"], await Page());
        Assert.Equal(await Server(), await Page());
        Assert.Contains("### later", await http.GetStringAsync("/mcp-docs/catalog.md", TestContext.Current.CancellationToken));
        Assert.True(tools.Remove(first));
        Assert.Equal(["later"], await Page());
    }

    [Theory]
    [InlineData("Development", null, true)]
    [InlineData("Staging", null, false)]
    [InlineData("Production", null, false)]
    [InlineData("Staging", true, true)]
    [InlineData("Production", true, true)]
    [InlineData("Development", false, false)]
    public async Task Description_warnings_show_in_Development_unless_told_otherwise_and_are_always_logged(string environment, bool? show, bool shown)
    {
        List<string> log = [];
        await using WebApplication app = await StartAsync(a => { a.MapMcp("/mcp"); a.MapMcpDocs(configure: o => o.ShowDescriptionWarnings = show); },
            o => o.ToolCollection = [McpServerTool.Create(() => "ok", new() { Name = "bare" })], log, environment);
        // Hidden means not sent, in the page's file export too.
        foreach (string file in new[] { "catalog.json", "docs.html" })
        {
            Assert.Equal(shown, (await app.GetTestClient().GetStringAsync("/mcp-docs/" + file, TestContext.Current.CancellationToken)).Contains("No description.", StringComparison.Ordinal));
        }

        Assert.Contains(log, l => l.Contains("tool bare: No description.", StringComparison.Ordinal));
        // A published page leaves them out wherever it is made, unless asked.
        Assert.Equal(show == true, (await McpDocsSnapshot.CreateHtmlAsync(app.Services, o => o.ShowDescriptionWarnings = show)).Contains("No description.", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_server_that_lists_from_its_own_handler_is_said_to_be_incomplete(bool handler)
    {
        List<string> log = [];
        await using WebApplication app = await StartAsync(a => { a.MapMcp("/mcp"); a.MapMcpDocs(); }, o =>
        {
            o.ToolCollection = [McpServerTool.Create(() => "ok", new() { Name = "registered" })];
            if (handler)
            {
                o.Handlers.ListToolsHandler = (_, _) => ValueTask.FromResult(new ModelContextProtocol.Protocol.ListToolsResult());
            }
        }, log);
        HttpClient http = app.GetTestClient();

        Assert.Equal(handler, log.Any(l => l.Contains("lists tools from a handler of its own", StringComparison.Ordinal)));
        JsonNode docs = JsonNode.Parse(await http.GetStringAsync("/mcp-docs/catalog.json", TestContext.Current.CancellationToken))!["docs"]!;
        Assert.Equal(handler ? ["tools"] : null, docs["unlisted"]?.AsArray().Select(k => (string)k!).ToArray());
        foreach (string file in new[] { "catalog.md", "llms.txt" })
        {
            Assert.Equal(handler, (await http.GetStringAsync("/mcp-docs/" + file, TestContext.Current.CancellationToken)).Contains("This may not be everything: the server also lists tools", StringComparison.Ordinal));
        }
    }

    [Fact]
    public async Task Without_ServerInfo_the_page_names_the_server_as_clients_see_it()
    {
        await using WebApplication app = await StartAsync(a => { a.MapMcp("/mcp"); a.MapMcpDocs(); });
        await using McpClient mcp = await McpClient.CreateAsync(
            new HttpClientTransport(new() { Endpoint = new Uri("http://localhost/mcp") }, app.GetTestClient(), ownsHttpClient: true),
            cancellationToken: TestContext.Current.CancellationToken);
        JsonNode catalog = JsonNode.Parse(await app.GetTestClient().GetStringAsync("/mcp-docs/catalog.json", TestContext.Current.CancellationToken))!;

        Assert.NotNull(mcp.ServerInfo);
        Assert.Equal(mcp.ServerInfo.Name, (string?)catalog["server"]!["name"]);
        Assert.Equal(mcp.ServerInfo.Version, (string?)catalog["server"]!["version"]);
        Assert.Contains($"<title>{mcp.ServerInfo.Name}</title>", await app.GetTestClient().GetStringAsync("/mcp-docs/", TestContext.Current.CancellationToken));
        // A snapshot is a contract to check in, and in a test the entry assembly is the test runner.
        Assert.DoesNotContain(Assembly.GetEntryAssembly()!.GetName().Name!, await McpDocsSnapshot.CreateAsync(app.Services));
    }

    private sealed class ListLogger(List<string> lines) : ILoggerProvider, ILogger
    {
        public ILogger CreateLogger(string categoryName) => this;
        public void Dispose() { }
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            lock (lines)
            {
                lines.Add(formatter(state, exception));
            }
        }
    }
}

/// <summary>Measures the process's memory, so it runs on its own.</summary>
[CollectionDefinition(nameof(MemoryTests), DisableParallelization = true)]
[Collection(nameof(MemoryTests))]
public class MemoryTests
{
    [Fact]
    public async Task Exports_for_made_up_hosts_do_not_pile_up_in_memory()
    {
        const int PageBytes = 1024 * 1024;
        await using WebApplication app = await HostingTests.StartAsync(a => { a.MapMcp("/mcp"); a.MapMcpDocs(configure: o => o.Description = new string('x', PageBytes)); });
        HttpClient http = app.GetTestClient();
        await http.GetAsync("/mcp-docs/catalog.md", TestContext.Current.CancellationToken);
        long before = GC.GetTotalMemory(forceFullCollection: true);
        for (int i = 0; i < 100; i++)
        {
            using HttpRequestMessage req = new HttpRequestMessage(HttpMethod.Head, "/mcp-docs/catalog.md");
            req.Headers.Host = $"h{i}.example";
            using HttpResponseMessage res = await http.SendAsync(req, TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        }

        // 100 pages of 1 MB went through; the cache keeps at most 16 of them, with slack for everything else.
        long kept = GC.GetTotalMemory(forceFullCollection: true) - before;
        Assert.True(kept < 50 * PageBytes, $"kept {kept / PageBytes} MB");
    }
}
