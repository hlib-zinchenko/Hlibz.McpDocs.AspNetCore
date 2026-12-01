using System.ComponentModel;
using System.Text.Json.Nodes;

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

using ModelContextProtocol.AspNetCore;
using ModelContextProtocol.Client;
using ModelContextProtocol.Server;

using Xunit;

namespace Hlibz.McpDocs.AspNetCore.Tests;

/// <summary>
/// <see cref="McpDocsOptions.Include"/>: one server mapped at two routes, members' <c>/mcp</c> and admins' gated
/// <c>/admin/mcp</c>, narrowed per route in <c>ConfigureSessionOptions</c>, with a docs page for each.
/// </summary>
public class IncludeTests
{
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
    private sealed class AdminMcpAttribute : Attribute;

    private static bool IsAdmin(IMcpServerPrimitive p) => p.Metadata.OfType<AdminMcpAttribute>().Any();

    [McpServerToolType]
    public sealed class MemberTools
    {
        [McpServerTool(Name = "get_thing", ReadOnly = true), Description("Gets a thing.")]
        public string GetThing([Description("The id")] string id) => id;

        [McpServerTool(Name = "list_things", ReadOnly = true), Description("Lists things.")]
        public string ListThings() => "t-1";
    }

    [McpServerToolType]
    [AdminMcp]
    public sealed class AdminTools
    {
        [McpServerTool(Name = "purge_things", Destructive = true), Description("Deletes every thing.")]
        public string PurgeThings() => "purged";

        [McpServerTool(Name = "admin_sloppy")]
        public string AdminSloppy(string id) => id;
    }

    [McpServerPromptType]
    public sealed class Prompts
    {
        [McpServerPrompt(Name = "greet"), Description("Greets someone.")]
        public string Greet([Description("Who")] string name) => "Hello " + name;

        [McpServerPrompt(Name = "audit"), Description("Audits the things.")]
        [AdminMcp]
        public string Audit() => "Audit the things.";
    }

    private sealed class SplitApp : IAsyncDisposable
    {
        public required WebApplication App { get; init; }

        public HttpClient Client(string? roles = null)
        {
            HttpClient c = App.GetTestClient();
            if (roles is not null)
            {
                c.DefaultRequestHeaders.Add("X-Roles", roles);
            }

            return c;
        }

        public Task<McpClient> McpAsync(string path, string? roles = null) =>
            McpClient.CreateAsync(new HttpClientTransport(new() { Endpoint = new Uri("http://localhost" + path) }, Client(roles), ownsHttpClient: true),
                cancellationToken: TestContext.Current.CancellationToken);

        public async Task<JsonNode> CatalogAsync(string docs, string? roles = null) =>
            JsonNode.Parse(await Client(roles).GetStringAsync(docs + "/catalog.json", TestContext.Current.CancellationToken))!;

        public ValueTask DisposeAsync() => App.DisposeAsync();
    }

    private static readonly Action<McpDocsOptions> MembersDocs = d => { d.McpEndpoint = "/mcp"; d.Include = p => !IsAdmin(p); };
    private static readonly Action<McpDocsOptions> AdminDocs = d => { d.McpEndpoint = "/admin/mcp"; d.Include = IsAdmin; d.Title = "Admin"; };

    private static async Task<SplitApp> StartAsync(bool gateMembers = false, bool publicMembersDocs = false)
    {
        WebApplicationBuilder builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders();
        builder.Services.AddAuthentication("Test").AddScheme<AuthenticationSchemeOptions, TestApp.TestAuthHandler>("Test", null);
        builder.Services.AddAuthorization();
        builder.Services
            .AddMcpServer(o => o.ServerInfo = new() { Name = "split-server", Version = "1.0.0" })
            .WithHttpTransport(o => o.ConfigureSessionOptions = (ctx, options, _) =>
            {
                // The README's recipe: assign narrowed collections, never remove from the registered ones.
                bool admin = ctx.Request.Path.StartsWithSegments("/admin/mcp");
                options.ToolCollection = [.. options.ToolCollection!.Where(t => IsAdmin(t) == admin)];
                options.PromptCollection = [.. options.PromptCollection!.Where(p => IsAdmin(p) == admin)];
                return Task.CompletedTask;
            })
            .WithTools<MemberTools>()
            .WithTools<AdminTools>()
            .WithPrompts<Prompts>();

        WebApplication app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        IEndpointConventionBuilder members = app.MapMcp("/mcp");
        if (gateMembers)
        {
            members.RequireAuthorization();
        }

        app.MapMcp("/admin/mcp").RequireAuthorization(p => p.RequireRole("admin"));
        IEndpointConventionBuilder membersDocs = app.MapMcpDocs("/mcp-docs", MembersDocs);
        if (publicMembersDocs)
        {
            membersDocs.AllowAnonymous();
        }

        app.MapMcpDocs("/admin/mcp-docs", AdminDocs).RequireAuthorization(p => p.RequireRole("admin"));
        await app.StartAsync(TestContext.Current.CancellationToken);
        return new SplitApp { App = app };
    }

    private static List<string> Names(JsonNode catalog, string section) =>
        catalog[section]!.AsArray().Select(e => (string)e!["definition"]!["name"]!).Order(StringComparer.Ordinal).ToList();

    [Fact]
    public async Task Each_page_lists_what_its_endpoint_returns()
    {
        await using SplitApp app = await StartAsync();

        // Alternate the routes: a ConfigureSessionOptions that changed the registered collections would show here.
        for (int round = 0; round < 2; round++)
        {
            foreach ((string docs, string endpoint, string? roles) in new[] { ("/mcp-docs", "/mcp", (string?)null), ("/admin/mcp-docs", "/admin/mcp", "admin") })
            {
                JsonNode catalog = await app.CatalogAsync(docs, roles);
                await using McpClient client = await app.McpAsync(endpoint, roles);
                IList<McpClientTool> tools = await client.ListToolsAsync(cancellationToken: TestContext.Current.CancellationToken);
                IList<McpClientPrompt> prompts = await client.ListPromptsAsync(cancellationToken: TestContext.Current.CancellationToken);

                Assert.Equal(tools.Select(t => t.Name).Order(StringComparer.Ordinal), Names(catalog, "tools"));
                Assert.Equal(prompts.Select(p => p.Name).Order(StringComparer.Ordinal), Names(catalog, "prompts"));
                Assert.Equal(endpoint, (string?)catalog["docs"]!["mcpEndpoint"]);
            }
        }

        Assert.Equal(["get_thing", "list_things"], Names(await app.CatalogAsync("/mcp-docs"), "tools"));
        Assert.Equal(["admin_sloppy", "purge_things"], Names(await app.CatalogAsync("/admin/mcp-docs", "admin"), "tools"));
    }

    [Fact]
    public async Task Exports_leave_out_what_the_page_does_not_list()
    {
        await using SplitApp app = await StartAsync();
        foreach (string file in new[] { "catalog.md", "llms.txt", "docs.html" })
        {
            string members = await app.Client().GetStringAsync("/mcp-docs/" + file, TestContext.Current.CancellationToken);
            Assert.Contains("get_thing", members);
            Assert.DoesNotContain("purge_things", members);
            Assert.DoesNotContain("audit", members);

            string admin = await app.Client("admin").GetStringAsync("/admin/mcp-docs/" + file, TestContext.Current.CancellationToken);
            Assert.Contains("purge_things", admin);
            Assert.DoesNotContain("get_thing", admin);
        }
    }

    [Fact]
    public async Task A_snapshot_follows_Include()
    {
        await using SplitApp app = await StartAsync();
        JsonNode members = JsonNode.Parse(await McpDocsSnapshot.CreateAsync(app.App.Services, MembersDocs))!;
        JsonNode admin = JsonNode.Parse(await McpDocsSnapshot.CreateAsync(app.App.Services, AdminDocs))!;
        Assert.Equal(["get_thing", "list_things"], Names(members, "tools"));
        Assert.Equal(["greet"], Names(members, "prompts"));
        Assert.Equal(["admin_sloppy", "purge_things"], Names(admin, "tools"));
        Assert.Equal(["audit"], Names(admin, "prompts"));
    }

    [Fact]
    public async Task Description_warnings_cover_only_what_the_page_lists()
    {
        await using SplitApp app = await StartAsync();
        McpServerOptions server = app.App.Services.GetRequiredService<IOptions<McpServerOptions>>().Value;
        Assert.DoesNotContain(McpDocsQuality.Warnings(server, p => !IsAdmin(p)), w => w.Contains("admin_sloppy", StringComparison.Ordinal));
        Assert.Contains(McpDocsQuality.Warnings(server, IsAdmin), w => w.Contains("admin_sloppy", StringComparison.Ordinal));
        Assert.Contains(McpDocsQuality.Warnings(server), w => w.Contains("admin_sloppy", StringComparison.Ordinal));
    }

    [Fact]
    public async Task An_open_page_warns_only_when_its_own_endpoint_is_gated()
    {
        const string Leak = "requires authorization but the docs page";
        await using (SplitApp app = await StartAsync())
        {
            McpDocsOptions members = new McpDocsOptions();
            MembersDocs(members);
            Assert.DoesNotContain(McpDocsEndpointDiscovery.Resolve(app.App.Services, members, "/mcp-docs").Warnings, w => w.Contains(Leak, StringComparison.Ordinal));

            // The admins' page is gated itself, so its gated endpoint is no leak either.
            McpDocsOptions admin = new McpDocsOptions();
            AdminDocs(admin);
            Assert.DoesNotContain(McpDocsEndpointDiscovery.Resolve(app.App.Services, admin, "/admin/mcp-docs").Warnings, w => w.Contains(Leak, StringComparison.Ordinal));

            // An absolute URL names no route: any gated MapMcp route counts.
            McpDocsOptions gateway = new McpDocsOptions { McpEndpoint = "https://gateway.example.com/mcp" };
            Assert.Contains(McpDocsEndpointDiscovery.Resolve(app.App.Services, gateway, "/mcp-docs").Warnings, w => w.Contains(Leak, StringComparison.Ordinal));
        }

        await using (SplitApp app = await StartAsync(gateMembers: true))
        {
            McpDocsOptions members = new McpDocsOptions();
            MembersDocs(members);
            Assert.Contains(McpDocsEndpointDiscovery.Resolve(app.App.Services, members, "/mcp-docs").Warnings, w => w.Contains(Leak, StringComparison.Ordinal));
        }

        // AllowAnonymous() says the page is public on purpose.
        await using (SplitApp app = await StartAsync(gateMembers: true, publicMembersDocs: true))
        {
            McpDocsOptions members = new McpDocsOptions();
            MembersDocs(members);
            Assert.DoesNotContain(McpDocsEndpointDiscovery.Resolve(app.App.Services, members, "/mcp-docs").Warnings, w => w.Contains(Leak, StringComparison.Ordinal));
        }
    }

    [Fact]
    public async Task A_rejected_gated_tool_stays_out_for_a_viewer_who_may_call_it()
    {
        await using TestApp app = await TestApp.StartAsync(o =>
        {
            o.GatedPrimitives = McpDocsGatedPrimitives.Hide;
            o.Include = p => p is not McpServerTool { ProtocolTool.Name: "delete_thing" };
        });
        JsonNode catalog = JsonNode.Parse(await app.Client("admin").GetStringAsync("/mcp-docs/catalog.json", TestContext.Current.CancellationToken))!;
        List<string> tools = Names(catalog, "tools");
        Assert.DoesNotContain("delete_thing", tools);
        Assert.Contains("get_thing", tools);
        Assert.NotEmpty(catalog["prompts"]!.AsArray());
        Assert.NotEmpty(catalog["resources"]!.AsArray());
    }

    [Fact]
    public async Task Include_can_leave_out_resources_and_templates()
    {
        await using TestApp app = await TestApp.StartAsync(o => o.Include = p => p is not McpServerResource);
        JsonNode catalog = JsonNode.Parse(await app.Client().GetStringAsync("/mcp-docs/catalog.json", TestContext.Current.CancellationToken))!;
        Assert.Empty(catalog["resources"]!.AsArray());
        Assert.Empty(catalog["resourceTemplates"]!.AsArray());
        Assert.NotEmpty(catalog["tools"]!.AsArray());
    }
}
