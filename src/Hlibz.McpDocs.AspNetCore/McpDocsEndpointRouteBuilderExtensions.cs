using System.Collections.Concurrent;
using System.Net;
using System.Reflection;
using System.Text;
using System.Text.Json.Nodes;

using Hlibz.McpDocs.AspNetCore;

using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Primitives;
using Microsoft.Net.Http.Headers;

using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace Microsoft.AspNetCore.Builder;

/// <summary>Maps the MCP docs page.</summary>
public static class McpDocsEndpointRouteBuilderExtensions
{
    private static readonly string[] GetHead = [HttpMethods.Get, HttpMethods.Head];

    // Exports are cached per catalog variant, origin and path. The origin comes from the Host header, so the cache is
    // capped rather than trusting it: by size, since one docs.html of a large server is about a megabyte.
    private const long MaxCachedExportBytes = 16 * 1024 * 1024;

    // What the SDK tells clients when McpServerOptions.ServerInfo isn't set, so the page names the server as they see it.
    private static readonly AssemblyName DefaultServer = (Assembly.GetEntryAssembly() ?? Assembly.GetExecutingAssembly()).GetName();

    /// <summary>
    /// Maps a docs page for the MCP server registered in DI:
    /// <c>{pattern}/</c> (page), <c>{pattern}/catalog.json</c> and <c>{pattern}/_assets/*</c>.
    /// Returns the route group so <c>.RequireAuthorization()</c> etc. cover the page, the JSON and the assets.
    /// </summary>
    public static RouteGroupBuilder MapMcpDocs(this IEndpointRouteBuilder endpoints, string pattern = "/mcp-docs", Action<McpDocsOptions>? configure = null)
    {
        McpDocsOptions docs = new McpDocsOptions();
        configure?.Invoke(docs);
        docs.Validate();

        McpDocsAssets assets = McpDocsAssets.Load(docs);
        ConcurrentDictionary<string, McpDocsCatalog> catalogs = new ConcurrentDictionary<string, McpDocsCatalog>(); // keyed by PathBase
        MemoryCache exports = new MemoryCache(new MemoryCacheOptions { SizeLimit = MaxCachedExportBytes });

        // The pattern as given. Inside another route group the page's real path is longer: PagePath finds it once the
        // app has started, and requests use their own path.
        string basePath = "/" + pattern.Trim('/');

        // Set once the app has started, if the setup is wrong. The app is stopped then; until it is, every docs
        // request fails with the same message instead of serving wrong connect snippets.
        string? setupError = null;
        void ThrowIfMisconfigured()
        {
            if (Volatile.Read(ref setupError) is { } e)
            {
                throw new InvalidOperationException(e);
            }
        }

        bool showWarnings = docs.ShowDescriptionWarnings ?? endpoints.ServiceProvider.GetService<IHostEnvironment>()?.IsDevelopment() ?? false;

        McpDocsCatalog GetCatalog(HttpContext ctx)
        {
            string pb = ctx.Request.PathBase.Value ?? "";
            // Rebuilt when tools, prompts or resources were added or removed since: the SDK lists those right away.
            if (catalogs.TryGetValue(pb, out McpDocsCatalog? cached) && cached.IsCurrent())
            {
                return cached;
            }

            McpServerOptions server = ctx.RequestServices.GetRequiredService<IOptions<McpServerOptions>>().Value;
            string found = McpDocsEndpointDiscovery.Resolve(ctx.RequestServices, docs, basePath).Endpoint;
            string endpoint = found.StartsWith('/') ? pb + found : found;
            Implementation info = server.ServerInfo
                ?? new Implementation { Name = DefaultServer.Name ?? "mcp-server", Version = DefaultServer.Version?.ToString() ?? "1.0.0" };
            McpDocsCatalog catalog = new McpDocsCatalog(server, docs, endpoint, showWarnings, pb, McpDocsTryItOptions.Unavailable(ctx.RequestServices), info);
            catalogs[pb] = catalog;
            return catalog;
        }

        PageMarker marker = new PageMarker();
        RouteGroupBuilder group = endpoints.MapGroup(pattern).WithMetadata(marker);

        // Endpoints are only complete once the app has built its pipeline, so check when it starts.
        IServiceProvider services = endpoints.ServiceProvider;
        IHostApplicationLifetime lifetime = services.GetRequiredService<IHostApplicationLifetime>();
        lifetime.ApplicationStarted.Register(() =>
        {
            ILogger log = services.GetRequiredService<ILoggerFactory>().CreateLogger("Hlibz.McpDocs.AspNetCore");
            McpDocsEndpointDiscovery.Result check = McpDocsEndpointDiscovery.Resolve(services, docs, PagePath(services, marker) ?? basePath);
            foreach (string w in check.Warnings)
            {
                log.LogWarning("{Message}", w);
            }

            McpServerOptions? server = services.GetService<IOptions<McpServerOptions>>()?.Value;
            if (server is not null && McpDocsCatalog.Unlisted(server) is { Count: > 0 } unlisted)
            {
                log.LogWarning("The MCP server lists {Kinds} from a handler of its own. The docs page at '{Path}' can't see those: it lists what is registered, and says it may be incomplete.",
                    string.Join(", ", unlisted), PagePath(services, marker) ?? basePath);
            }

            if (docs.CheckDescriptions && server is not null)
            {
                foreach (string w in McpDocsQuality.Warnings(server, docs.Include))
                {
                    log.LogWarning("{Message}", w);
                }
            }

            if (check.Errors.Count == 0)
            {
                return;
            }

            foreach (string e in check.Errors)
            {
                log.LogCritical("{Message}", e);
            }

            Volatile.Write(ref setupError, "MCP docs are misconfigured: " + string.Join(" ", check.Errors));
            lifetime.StopApplication();
        });

        // "/mcp-docs" → "/mcp-docs/" so relative asset URLs resolve.
        group.MapMethods("", GetHead, ctx =>
        {
            ThrowIfMisconfigured();
            if (ctx.Request.Path.Value?.EndsWith('/') == true)
            {
                return Page(ctx, docs, assets);
            }

            // The request's own path, not the pattern: that one lacks an outer group's prefix and has no route values.
            ctx.Response.Redirect(ctx.Request.PathBase.Add(ctx.Request.Path).ToUriComponent() + "/" + ctx.Request.QueryString);
            return Task.CompletedTask;
        }).ExcludeFromDescription(); // routing ignores the trailing slash, so this one route serves both forms

        group.MapMethods("/catalog.json", GetHead, async ctx =>
        {
            ThrowIfMisconfigured();
            // Content depends on the viewer once anything is [Authorize]d: never let a shared cache keep it.
            McpDocsCatalog.Result result = await GetCatalog(ctx).GetAsync(ctx);
            await Send(ctx, result.Json, "application/json; charset=utf-8", result.ETag, "private, no-cache");
        }).ExcludeFromDescription();

        // Exports derived from the catalog, so they list exactly what this viewer's catalog.json does. Rendered
        // once per catalog variant, origin and path; a repeat request is a lookup while the cache has room.
        async Task Export(HttpContext ctx, string file, string contentType, Func<McpDocsExports.Source, string?> render, string? attachment = null, int depth = 0)
        {
            ThrowIfMisconfigured();
            McpDocsCatalog.Result result = await GetCatalog(ctx).GetAsync(ctx);
            HttpRequest req = ctx.Request;
            string origin = $"{req.Scheme}://{req.Host}";
            string pathBase = req.PathBase.Value ?? "";
            string self = req.Path.ToUriComponent().TrimEnd('/');
            string docsPath = self; // where catalog.md and its siblings are served; "" at the root
            for (int i = 0; i <= depth; i++) // the file, then the folders it is in
            {
                docsPath = docsPath[..docsPath.LastIndexOf('/')];
            }

            string key = string.Join('\n', file, result.ETag, origin, pathBase, docsPath);
            if (!exports.TryGetValue(key, out McpDocsAsset? export) || export is null)
            {
                if (render(new McpDocsExports.Source(JsonNode.Parse(result.Json)!, result.ETag, origin, pathBase, docsPath)) is not { } text)
                {
                    ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                    return;
                }

                byte[] body = Encoding.UTF8.GetBytes(text);
                export = new McpDocsAsset(body, contentType, McpDocsCatalog.ETagOf(body), "");
                // Past the limit the cache drops its least recently used entries instead of growing.
                exports.Set(key, export, new MemoryCacheEntryOptions { Size = body.Length + (key.Length * sizeof(char)) });
            }
            if (attachment is not null)
            {
                ContentDispositionHeaderValue disposition = new ContentDispositionHeaderValue("attachment");
                disposition.SetHttpFileName(attachment);
                ctx.Response.Headers.ContentDisposition = disposition.ToString();
            }
            await Send(ctx, export.Bytes, contentType, export.ETag, "private, no-cache");
        }

        group.MapMethods("/catalog.md", GetHead, ctx => Export(ctx, "catalog.md", "text/markdown; charset=utf-8", McpDocsExports.Markdown))
            .ExcludeFromDescription();

        // The same per primitive, at tools/{name}.md and so on. One this viewer can't see is a 404 like one that isn't there.
        foreach (string folder in McpDocsExports.Folders)
        {
            group.MapMethods("/" + folder + "/{*file}", GetHead, ctx =>
            {
                string file = ((string?)ctx.Request.RouteValues["file"] ?? "").TrimEnd('/');
                if (!file.EndsWith(".md", StringComparison.Ordinal))
                {
                    ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                    return Task.CompletedTask;
                }

                return Export(ctx, folder + "/" + file, "text/markdown; charset=utf-8", s => McpDocsExports.Single(s, folder, file[..^3]), depth: 1 + file.Count(ch => ch == '/'));
            }).ExcludeFromDescription();
        }

        // llms.txt convention, scoped to the docs group: a short index that links to catalog.md and to each primitive's own file.
        group.MapMethods("/llms.txt", GetHead, ctx => Export(ctx, "llms.txt", "text/plain; charset=utf-8", McpDocsExports.LlmsTxt))
            .ExcludeFromDescription();

        if (docs.RegistryName is { } registryName)
        {
            group.MapMethods("/server.json", GetHead, ctx => Export(ctx, "server.json", "application/json; charset=utf-8", s => McpDocsExports.ServerJson(s, registryName)))
                .ExcludeFromDescription();
        }

        // The page as one self-contained file, as this viewer sees it: the download button's target.
        if (docs.HtmlExport)
        {
            group.MapMethods("/docs.html", GetHead, ctx =>
            {
                McpServerOptions server = ctx.RequestServices.GetRequiredService<IOptions<McpServerOptions>>().Value;
                string key = docs.ServerKey ?? McpDocsCatalog.Slug(server.ServerInfo?.Name ?? DefaultServer.Name ?? "mcp-server");
                // ?theme=light|dark|system: the viewer's mode on the page, so the file opens the way they saw it.
                McpDocsColorMode mode = (string?)ctx.Request.Query["theme"] switch
                {
                    "light" => McpDocsColorMode.Light,
                    "dark" => McpDocsColorMode.Dark,
                    "system" => McpDocsColorMode.System,
                    _ => docs.DefaultColorMode,
                };
                return Export(ctx, "docs.html\n" + mode, "text/html; charset=utf-8", s => McpDocsStaticPage.FromRequest(s, docs, assets, mode),
                    attachment: (key.Length > 0 ? key : "mcp-server") + "-docs.html");
            }).ExcludeFromDescription();
        }

        group.MapMethods("/_assets/{file}", GetHead, ctx =>
        {
            if (ctx.Request.RouteValues["file"] is string file && assets.Files.TryGetValue(file, out McpDocsAsset? a))
            {
                return Send(ctx, a.Bytes, a.ContentType, a.ETag, "public, max-age=31536000, immutable");
            }

            ctx.Response.StatusCode = StatusCodes.Status404NotFound;
            return Task.CompletedTask;
        }).ExcludeFromDescription();

        return group;
    }

    /// <summary>On every endpoint of one <c>MapMcpDocs</c> call, to find them among the app's routes.</summary>
    private sealed class PageMarker;

    /// <summary>The page's full route, with the prefixes of any groups it is mapped in: the shortest of its endpoints.</summary>
    private static string? PagePath(IServiceProvider services, PageMarker marker) =>
        services.GetServices<EndpointDataSource>().SelectMany(d => d.Endpoints).OfType<RouteEndpoint>()
            .Where(e => e.Metadata.Contains(marker))
            .Select(e => "/" + (e.RoutePattern.RawText ?? "").Trim('/'))
            .MinBy(p => p.Length);

    private static Task Page(HttpContext ctx, McpDocsOptions docs, McpDocsAssets assets)
    {
        Implementation? info = ctx.RequestServices.GetService<IOptions<McpServerOptions>>()?.Value.ServerInfo;
        string title = WebUtility.HtmlEncode(docs.Title ?? info?.Title ?? info?.Name ?? DefaultServer.Name ?? "MCP server");
        string html = assets.PageTemplate
            .Replace("{{title}}", title)
            .Replace("{{download}}", docs.HtmlExport ? " data-download=\"docs.html\"" : "")
            .Replace("{{mode}}", docs.DefaultColorMode switch { McpDocsColorMode.Light => " data-theme=\"light\"", McpDocsColorMode.Dark => " data-theme=\"dark\"", _ => "" })
            .Replace("{{theme}}", assets.Files.TryGetValue("theme.css", out McpDocsAsset? theme) ? $"<link rel=\"stylesheet\" href=\"_assets/theme.css?v={theme.Version}\">" : "")
            .Replace("{{print}}", assets.Files.TryGetValue("print.css", out McpDocsAsset? print) ? $"<link rel=\"stylesheet\" media=\"print\" href=\"_assets/print.css?v={print.Version}\">" : "")
            .Replace("{{css}}", "_assets/app.css?v=" + assets.Files["app.css"].Version)
            .Replace("{{js}}", "_assets/app.js?v=" + assets.Files["app.js"].Version);

        IHeaderDictionary h = ctx.Response.Headers;
        // Ours is a default: an app with its own CSP middleware has already set the header, and wins.
        if (!h.ContainsKey(HeaderNames.ContentSecurityPolicy))
        {
            h.ContentSecurityPolicy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
        }

        h.XContentTypeOptions = "nosniff";
        h["Referrer-Policy"] = "no-referrer";
        h.CacheControl = "no-cache";
        return Write(ctx, Encoding.UTF8.GetBytes(html), "text/html; charset=utf-8");
    }

    /// <summary>Writes <paramref name="body"/> with its validator, or a 304 when the client already has it.</summary>
    private static Task Send(HttpContext ctx, byte[] body, string contentType, string etag, string cacheControl)
    {
        HttpResponse res = ctx.Response;
        res.Headers.ETag = etag;
        res.Headers.CacheControl = cacheControl;
        res.Headers.XContentTypeOptions = "nosniff";
        if (NoneMatch(ctx.Request.Headers.IfNoneMatch, etag))
        {
            res.StatusCode = StatusCodes.Status304NotModified;
            return Task.CompletedTask;
        }
        return Write(ctx, body, contentType);
    }

    /// <summary>Headers always; the body only for GET (a HEAD response carries the length it would have).</summary>
    private static Task Write(HttpContext ctx, byte[] body, string contentType)
    {
        ctx.Response.ContentType = contentType;
        ctx.Response.ContentLength = body.Length;
        return HttpMethods.IsHead(ctx.Request.Method) ? Task.CompletedTask : ctx.Response.Body.WriteAsync(body).AsTask();
    }

    /// <summary>
    /// <c>If-None-Match</c> with the weak comparison RFC 9110 prescribes for it: <c>W/"x"</c> matches <c>"x"</c>
    /// (proxies that compress often weaken a strong ETag), and <c>*</c> matches anything.
    /// </summary>
    internal static bool NoneMatch(StringValues header, string etag)
    {
        foreach (string? value in header)
        {
            if (value is null)
            {
                continue;
            }

            foreach (string part in value.Split(','))
            {
                string tag = part.Trim();
                if (tag == "*")
                {
                    return true;
                }

                if (tag.StartsWith("W/", StringComparison.Ordinal))
                {
                    tag = tag[2..];
                }

                if (tag == etag)
                {
                    return true;
                }
            }
        }
        return false;
    }
}
