using ModelContextProtocol.Server;

namespace Hlibz.McpDocs.AspNetCore;

/// <summary>Options for the MCP docs page.</summary>
public sealed class McpDocsOptions
{
    /// <summary>Page title. Defaults to the server's title or name from <see cref="McpServerOptions.ServerInfo"/>.</summary>
    public string? Title { get; set; }

    /// <summary>Intro shown under the title. Markdown subset. Defaults to the server instructions.</summary>
    public string? Description { get; set; }

    /// <summary>
    /// Path of the MCP endpoint (as passed to <c>MapMcp</c>), or an absolute URL. Used in the connect snippets.
    /// Defaults to the route <c>MapMcp</c> mapped. A path that matches no mapped route stops the app at startup.
    /// </summary>
    public string? McpEndpoint { get; set; }

    /// <summary>Server key used in the generated client configs, e.g. <c>"acme-orders"</c>. Defaults to the server name.</summary>
    public string? ServerKey { get; set; }

    /// <summary>When set, connect snippets include this header with <see cref="AuthPlaceholder"/>, e.g. <c>Authorization</c>.</summary>
    public string? AuthHeader { get; set; }

    /// <summary>
    /// Registry name in reverse-DNS form with one slash, e.g. <c>"io.github.acme/orders"</c>. When set, the page serves
    /// <c>{pattern}/server.json</c>: a <c>server.json</c> for the MCP Registry with this server as a <c>remotes</c>
    /// entry. Not set = no <c>server.json</c> (the registry requires a name we can't derive).
    /// </summary>
    public string? RegistryName { get; set; }

    /// <summary>
    /// Show "Add to VS Code" and "Add to Cursor" buttons beside the connect snippets. They open the editor's own
    /// install dialog (<c>vscode:</c> / <c>cursor:</c> links); nothing is installed without the user confirming there.
    /// </summary>
    public bool InstallLinks { get; set; } = true;

    /// <summary>
    /// Offer the page as one self-contained HTML file: a download button beside the theme toggle, served from
    /// <c>{pattern}/docs.html</c>. The file shows what the viewer who downloads it sees, with the MCP endpoint as an
    /// absolute URL, and works without the app, like <see cref="McpDocsSnapshot.CreateHtmlAsync"/>. On by default.
    /// </summary>
    public bool HtmlExport { get; set; } = true;

    /// <summary>Placeholder value for <see cref="AuthHeader"/>.</summary>
    public string AuthPlaceholder { get; set; } = "Bearer <token>";

    /// <summary>Free text telling the reader how to get credentials. Markdown subset.</summary>
    public string? AuthHint { get; set; }

    /// <summary>
    /// Whether primitives gated with <c>[Authorize]</c> are listed for every viewer or only for those who pass their
    /// policy. Defaults to <see cref="McpDocsGatedPrimitives.Show"/>: like OpenAPI docs, the page documents
    /// everything the server offers, marks what each gated primitive requires, and the MCP endpoint still refuses
    /// callers without it.
    /// </summary>
    public McpDocsGatedPrimitives GatedPrimitives { get; set; } = McpDocsGatedPrimitives.Show;

    /// <summary>
    /// Which tools, prompts and resources this page lists: those the test accepts. <see langword="null"/> (the
    /// default) lists everything the server registered. The catalog, its exports, <see cref="McpDocsSnapshot"/> and
    /// the description warnings all follow it.
    /// </summary>
    /// <remarks>
    /// For one server mapped at several routes that each offer a part of it, e.g. <c>/mcp</c> for members and
    /// <c>/admin/mcp</c> for admins, narrowed per route in <c>HttpServerTransportOptions.ConfigureSessionOptions</c>:
    /// map one docs page per route, each with that route as <see cref="McpEndpoint"/> and the same test the route
    /// uses, so the page lists what its endpoint's <c>tools/list</c> returns. The docs page can't see what
    /// <c>ConfigureSessionOptions</c> does per request, so it needs the test spelled out. It narrows what is
    /// documented, never what the MCP endpoint serves.
    /// </remarks>
    public Func<IMcpServerPrimitive, bool>? Include { get; set; }

    /// <summary>
    /// Show each primitive's <c>_meta</c> on the page. Off by default: it is often implementation detail,
    /// and when off it is also left out of <c>catalog.json</c>.
    /// </summary>
    public bool ShowMeta { get; set; }

    /// <summary>
    /// Check descriptions: tools, prompts and resources without one, parameters and arguments without one, tools
    /// without annotations. Logged as warnings at startup, and shown on the page where
    /// <see cref="ShowDescriptionWarnings"/> says so. On by default; <see langword="false"/> turns off both.
    /// </summary>
    public bool CheckDescriptions { get; set; } = true;

    /// <summary>
    /// Whether the page shows what <see cref="CheckDescriptions"/> found. The warnings are for the server's authors, not
    /// its users, so <see langword="null"/> (the default) shows them only in the Development environment. Set it to show
    /// them elsewhere too, e.g. <c>!app.Environment.IsProduction()</c> to include staging. When they aren't shown they
    /// are also left out of <c>catalog.json</c>; the startup log has them either way.
    /// <see cref="McpDocsSnapshot"/> doesn't look at the environment: a page made with <see cref="McpDocsSnapshot.CreateHtmlAsync"/>
    /// has them only when this is <see langword="true"/>.
    /// </summary>
    public bool? ShowDescriptionWarnings { get; set; }

    /// <summary>
    /// Print as a light, plain document whatever the screen mode, without the sidebar and toolbar.
    /// Set to <c>false</c> to print the page as it looks on screen.
    /// </summary>
    public bool PrintStyles { get; set; } = true;

    /// <summary>Colour mode for first-time viewers. A viewer's own choice (the toggle) wins afterwards.</summary>
    public McpDocsColorMode DefaultColorMode { get; set; } = McpDocsColorMode.System;

    /// <summary>
    /// Accent colour: <c>#rgb</c>, <c>#rrggbb</c>, <c>rgb()</c>/<c>hsl()</c> or a colour name. Anything else
    /// throws when the page is mapped, so a value can't break out of the CSS declaration.
    /// </summary>
    public string? PrimaryColor { get; set; }

    /// <summary>
    /// Accent colour in dark mode, and on the code panel (dark in both modes). Defaults to <see cref="PrimaryColor"/>
    /// mixed toward white so it reads on dark backgrounds, else the dark preset's own. Set it for a near-black brand colour.
    /// </summary>
    public string? DarkModePrimaryColor { get; set; }

    /// <summary>Palette used in dark mode.</summary>
    public McpDocsDarkPreset DarkPreset { get; set; } = McpDocsDarkPreset.Default;

    /// <summary>
    /// CSS appended after the built-in stylesheet. Served as a file (<c>_assets/theme.css</c>), not inline,
    /// so the page's CSP keeps holding.
    /// </summary>
    public string? AdditionalCss { get; set; }

    /// <summary>
    /// Favicon: an <c>https:</c> URL, a <c>data:image/</c> URI, or a path (<c>~/</c> resolves against the
    /// PathBase). Defaults to the server's icon.
    /// </summary>
    public string? Favicon { get; set; }

    /// <summary>
    /// The try-it console's settings, or <see langword="null"/> while it is off. Off by default;
    /// <see cref="EnableTryIt"/> turns it on.
    /// </summary>
    public McpDocsTryItOptions? TryIt { get; private set; }

    /// <summary>
    /// Adds a "Try it" button to each tool, prompt and resource. It opens a console that calls the MCP endpoint from
    /// the viewer's browser, with the token they type sent in <see cref="AuthHeader"/> (<c>Authorization</c> when
    /// unset). See <see cref="McpDocsTryItOptions"/> for what it supports.
    /// </summary>
    /// <param name="configure">Optional settings for the console.</param>
    /// <returns>These options, for chaining.</returns>
    /// <remarks>
    /// The console is part of the page's script, so the page's Content-Security-Policy is unchanged. Calling this
    /// again keeps the earlier settings and applies <paramref name="configure"/> on top of them.
    /// </remarks>
    public McpDocsOptions EnableTryIt(Action<McpDocsTryItOptions>? configure = null)
    {
        TryIt ??= new McpDocsTryItOptions();
        configure?.Invoke(TryIt);
        return this;
    }

    internal List<McpDocsToolbarItem> ToolbarItems { get; } = [];

    /// <summary>
    /// Adds a link to the sidebar, e.g. a changelog or status page. <paramref name="url"/> is <c>http(s)://</c>,
    /// or a path (<c>~/</c> resolves against the PathBase). A link and nothing else: no HTML or script.
    /// </summary>
    public McpDocsOptions AddToolbarItem(string label, string url, bool newTab = true)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(label);
        ArgumentException.ThrowIfNullOrWhiteSpace(url);
        if (!McpDocsTheme.IsSafeLink(url))
        {
            throw new ArgumentException($"Toolbar URL '{url}' must start with http://, https://, ~/ or /.", nameof(url));
        }

        ToolbarItems.Add(new(label.Trim(), url.Trim(), newTab));
        return this;
    }

    internal void Validate()
    {
        foreach ((string? name, string? value) in new[] { (nameof(PrimaryColor), PrimaryColor), (nameof(DarkModePrimaryColor), DarkModePrimaryColor) })
        {
            if (value is not null && !McpDocsTheme.IsSafeColor(value))
            {
                throw new ArgumentException($"{name} '{value}' is not a hex, rgb(), hsl() or named colour.");
            }
        }

        if (RegistryName is not null && !System.Text.RegularExpressions.Regex.IsMatch(RegistryName, @"^[a-zA-Z0-9.-]+/[a-zA-Z0-9._-]+$"))
        {
            throw new ArgumentException($"RegistryName '{RegistryName}' must look like 'io.github.acme/orders' (reverse-DNS namespace, one slash).");
        }

        if (Favicon is not null && !McpDocsTheme.IsSafeFavicon(Favicon))
        {
            throw new ArgumentException($"Favicon '{Favicon}' must start with https://, data:image/, ~/ or /.");
        }
    }

    /// <summary>
    /// Assigns a sidebar group to each tool; <c>null</c> = ungrouped.
    /// Defaults to <see cref="McpDocsGrouping.ByAttribute"/> (reads <see cref="McpDocsGroupAttribute"/>).
    /// </summary>
    public Func<McpServerTool, string?> ToolGroup { get; set; } = McpDocsGrouping.ByAttribute;
}

/// <summary>
/// Puts a tool into a sidebar group on the docs page. Apply to the tool class (all its tools)
/// or to a single tool method (wins over the class).
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false)]
public sealed class McpDocsGroupAttribute(string name) : Attribute
{
    /// <summary>Group name shown in the sidebar.</summary>
    public string Name { get; } = name;
}

/// <summary>Built-in tool grouping strategies.</summary>
public static class McpDocsGrouping
{
    /// <summary>No groups.</summary>
    public static string? None(McpServerTool tool) => null;

    /// <summary>
    /// Uses <see cref="McpDocsGroupAttribute"/> from the tool's metadata. The SDK puts class attributes
    /// before method attributes, so the last one is the most specific.
    /// </summary>
    public static string? ByAttribute(McpServerTool tool) =>
        tool.Metadata.OfType<McpDocsGroupAttribute>().LastOrDefault()?.Name;

    /// <summary>Groups by the prefix before the first <c>_</c>, <c>.</c> or <c>-</c> in the tool name.</summary>
    public static string? ByNamePrefix(McpServerTool tool)
    {
        string name = tool.ProtocolTool.Name;
        int i = name.IndexOfAny(['_', '.', '-']);
        return i > 0 ? name[..i] : null;
    }
}

/// <summary>How the docs page treats primitives gated with <c>[Authorize]</c>, set through <see cref="McpDocsOptions.GatedPrimitives"/>.</summary>
public enum McpDocsGatedPrimitives
{
    /// <summary>
    /// List them for every viewer, with a lock badge naming the roles and policies they require. The catalog is the
    /// same for everyone and no policy is evaluated. The default.
    /// </summary>
    Show,

    /// <summary>
    /// List them only for viewers who pass their policy, the way the SDK's <c>AddAuthorizationFilters()</c> filters
    /// <c>tools/list</c>: a viewer sees what their MCP client would. The viewer is whoever the browser is signed
    /// in as, usually by cookie, so in an app whose MCP clients send bearer tokens most viewers see the anonymous view.
    /// </summary>
    Hide,
}

/// <summary>Colour mode for first-time viewers.</summary>
public enum McpDocsColorMode
{
    /// <summary>Follow the operating system.</summary>
    System,
    /// <summary>Light.</summary>
    Light,
    /// <summary>Dark.</summary>
    Dark,
}

/// <summary>Dark palettes.</summary>
public enum McpDocsDarkPreset
{
    /// <summary>The built-in neutral dark.</summary>
    Default,
    /// <summary>Deep blue-black.</summary>
    Midnight,
    /// <summary>Nord.</summary>
    Nord,
    /// <summary>GitHub's dark theme.</summary>
    GitHubDark,
}

internal sealed record McpDocsToolbarItem(string Label, string Url, bool NewTab);
