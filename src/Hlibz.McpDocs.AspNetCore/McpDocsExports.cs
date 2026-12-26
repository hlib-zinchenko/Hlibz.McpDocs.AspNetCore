using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Hlibz.McpDocs.AspNetCore;

/// <summary>
/// Renders the per-viewer catalog as Markdown (for agents and grep), an <c>llms.txt</c> index, and a
/// <c>server.json</c> for the MCP Registry. All three read the catalog JSON, so they can't list anything
/// <c>catalog.json</c> doesn't.
/// </summary>
internal static partial class McpDocsExports
{
    // DocsPath: where the files are served after PathBase, without a trailing slash ("" at the root).
    public sealed record Source(JsonNode Catalog, string ETag, string Origin, string PathBase, string DocsPath);

    private static string Title(JsonNode c) => (string?)c["docs"]?["title"] ?? (string?)c["server"]?["name"] ?? "MCP server";

    public static string Endpoint(Source s)
    {
        string e = (string?)s.Catalog["docs"]?["mcpEndpoint"] ?? "/mcp";
        return e.StartsWith('/') ? s.Origin + e : e;
    }

    private static string DocsUrl(Source s, string file) => s.Origin + s.PathBase + s.DocsPath + "/" + file;

    // ---- catalog.md ----

    public static string Markdown(Source s)
    {
        JsonNode c = s.Catalog;
        StringBuilder sb = new StringBuilder();
        sb.Append("# ").Append(Title(c)).Append('\n');
        if (Summary(c) is { } summary)
        {
            sb.Append("\n> ").Append(OneLine(summary)).Append('\n');
        }

        sb.Append("\n- Endpoint: ").Append(Endpoint(s)).Append(" (Streamable HTTP)\n");
        if ((string?)c["docs"]?["authHeader"] is { } header)
        {
            sb.Append("- Auth header: `").Append(header).Append("`\n");
        }

        if ((string?)c["docs"]?["authHint"] is { } hint)
        {
            sb.Append("- Credentials: ").Append(OneLine(hint)).Append('\n');
        }

        if ((string?)c["server"]?["version"] is { } version)
        {
            sb.Append("- Version: ").Append(version).Append('\n');
        }

        if ((string?)c["protocolVersion"] is { } pv)
        {
            sb.Append("- Protocol version: ").Append(pv).Append('\n');
        }

        Incomplete(sb, c);
        if ((string?)c["instructions"] is { } instructions)
        {
            sb.Append("\n## Instructions\n\n").Append(instructions.Trim()).Append('\n');
        }

        foreach (Kind kind in Kinds)
        {
            if (c[kind.Section] is not JsonArray { Count: > 0 } items)
            {
                continue;
            }

            sb.Append("\n## ").Append(kind.Heading).Append('\n');
            foreach (JsonNode? item in items)
            {
                sb.Append("\n### ").Append((string?)item!["definition"]!["name"]).Append('\n');
                kind.Write(sb, item["definition"]!, item);
            }
        }

        return sb.ToString();
    }

    private static void Incomplete(StringBuilder sb, JsonNode c)
    {
        if (c["docs"]?["unlisted"] is JsonArray { Count: > 0 } kinds)
        {
            sb.Append("\nThis may not be everything: the server also lists ").Append(string.Join(", ", kinds.Select(k => (string?)k)))
              .Append(" while it runs, which this can't show. Ask the server for its own list.\n");
        }
    }

    // ---- one file per primitive: tools/get_order.md ----

    /// <summary>One catalog section: its key in <c>catalog.json</c>, the folder its files are in, and how it is written.</summary>
    private sealed record Kind(string Section, string Folder, string Heading, string Singular, Action<StringBuilder, JsonNode, JsonNode> Write);

    private static readonly Kind[] Kinds =
    [
        new("tools", "tools", "Tools", "Tool", Tool),
        new("prompts", "prompts", "Prompts", "Prompt", Prompt),
        new("resources", "resources", "Resources", "Resource", Resource),
        new("resourceTemplates", "resource-templates", "Resource templates", "Resource template", Template),
    ];

    /// <summary>The folders beside <c>catalog.md</c> that hold a file per primitive.</summary>
    public static IEnumerable<string> Folders => Kinds.Select(k => k.Folder);

    /// <summary>
    /// The part of <see cref="Markdown"/> about one primitive, or <see langword="null"/> when this viewer's catalog has
    /// none by that name: a model can read the one tool it needs without the whole reference.
    /// </summary>
    public static string? Single(Source s, string folder, string name)
    {
        JsonNode c = s.Catalog;
        Kind kind = Kinds.First(k => k.Folder == folder);
        if (Named(c, kind).FirstOrDefault(x => x.Name == name).Item is not { } item)
        {
            return null;
        }

        JsonNode d = item["definition"]!;
        StringBuilder sb = new StringBuilder();
        sb.Append("# ").Append((string?)d["name"]).Append("\n\n")
          .Append(kind.Singular).Append(" of the MCP server ").Append(OneLine(Title(c))).Append(" at ").Append(Endpoint(s))
          .Append(" (Streamable HTTP). Everything it offers: ").Append(DocsUrl(s, "llms.txt")).Append('\n');
        kind.Write(sb, d, item);
        return sb.ToString();
    }

    /// <summary>
    /// A section's entries under names that are unique in it. A resource is identified by its URI and may share its name,
    /// so a repeated one gets a suffix (<c>files</c>, <c>files-2</c>). The page numbers them the same way for its anchors
    /// and its Markdown links: <c>assignIds</c> in app.js.
    /// </summary>
    private static IEnumerable<(string Name, JsonNode Item)> Named(JsonNode c, Kind kind)
    {
        HashSet<string> used = new HashSet<string>(StringComparer.Ordinal);
        foreach (JsonNode? item in c[kind.Section] as JsonArray ?? [])
        {
            string name = (string?)item!["definition"]!["name"] ?? "", unique = name;
            for (int n = 2; !used.Add(unique); n++)
            {
                unique = name + "-" + n;
            }

            yield return (unique, item);
        }
    }

    // A slash in a name stays one: routing doesn't decode %2F.
    private static string FilePath(Kind kind, string name) =>
        kind.Folder + "/" + string.Join('/', name.Split('/').Select(Uri.EscapeDataString)) + ".md";

    private static void Tool(StringBuilder sb, JsonNode d, JsonNode entry)
    {
        if ((string?)entry["group"] is { } group)
        {
            sb.Append("\nGroup: ").Append(group).Append('\n');
        }

        Description(sb, d);
        Flags(sb, d["annotations"]);
        Authorization(sb, entry);

        sb.Append("\nParameters:\n\n");
        Parameters(sb, d["inputSchema"]);
        if (d["outputSchema"] is JsonObject output)
        {
            sb.Append("\nResult (`structuredContent`):\n\n");
            if (Follow(output, "#", output).Node?["properties"] is JsonObject { Count: > 0 })
            {
                Parameters(sb, output);
            }
            else
            {
                // Not an object (allowed since protocol 2026-07-28): a list or a bare value.
                sb.Append("Type: `").Append(TypeOf(output, output)).Append("`. Clients on protocol 2025-11-25 or older receive it wrapped as `{ \"result\": ... }`.\n");
                (JsonNode? item, string? pointer) = Follow(output["items"], "#/items", output);
                if (item?["properties"] is JsonObject { Count: > 0 })
                {
                    sb.Append("\nEach item:\n\n");
                    Parameters(sb, item, output, pointer);
                }
            }
        }

        Errors(sb, entry);
    }

    // The errors McpDocsToolErrors lists; a column only when some entry has it.
    private static void Errors(StringBuilder sb, JsonNode entry)
    {
        if (entry["errors"] is not JsonArray { Count: > 0 } errors)
        {
            return;
        }

        bool described = errors.Any(e => e?["description"] is not null);
        bool guided = errors.Any(e => e?["guidance"] is not null);
        sb.Append("\nErrors (`isError: true`):\n\n| Code |").Append(described ? " Description |" : "").Append(guided ? " Guidance |" : "")
          .Append("\n|---|").Append(described ? "---|" : "").Append(guided ? "---|" : "").Append('\n');
        foreach (JsonNode? e in errors)
        {
            sb.Append("| `").Append((string?)e!["code"]).Append("` |");
            if (described)
            {
                sb.Append(' ').Append(Cell((string?)e["description"])).Append(" |");
            }

            if (guided)
            {
                sb.Append(' ').Append(Cell((string?)e["guidance"])).Append(" |");
            }

            sb.Append('\n');
        }
    }

    private static void Prompt(StringBuilder sb, JsonNode d, JsonNode entry)
    {
        Description(sb, d);
        Authorization(sb, entry);
        if (d["arguments"] is JsonArray { Count: > 0 } args)
        {
            sb.Append("\nArguments:\n\n| Name | Required | Description |\n|---|---|---|\n");
            foreach (JsonNode? a in args)
            {
                sb.Append("| `").Append((string?)a!["name"]).Append("` | ").Append((bool?)a["required"] == true ? "yes" : "no")
                  .Append(" | ").Append(Cell((string?)a["description"])).Append(" |\n");
            }
        }
        else
        {
            sb.Append("\nNo arguments.\n");
        }
    }

    private static void Resource(StringBuilder sb, JsonNode d, JsonNode entry)
    {
        sb.Append("\nURI: `").Append((string?)d["uri"]).Append("`\n");
        if ((string?)d["mimeType"] is { } mime)
        {
            sb.Append("\nMIME type: `").Append(mime).Append("`\n");
        }

        Description(sb, d);
        Authorization(sb, entry);
    }

    private static void Template(StringBuilder sb, JsonNode d, JsonNode entry)
    {
        sb.Append("\nURI template: `").Append((string?)d["uriTemplate"]).Append("`\n");
        if ((string?)d["mimeType"] is { } mime)
        {
            sb.Append("\nMIME type: `").Append(mime).Append("`\n");
        }

        Description(sb, d);
        Authorization(sb, entry);
    }

    private static void Description(StringBuilder sb, JsonNode d)
    {
        if ((string?)d["description"] is { Length: > 0 } text)
        {
            sb.Append('\n').Append(text.Trim()).Append('\n');
        }
    }

    private static void Flags(StringBuilder sb, JsonNode? a)
    {
        if (a is not JsonObject o)
        {
            return;
        }

        List<string> flags = new List<string>();
        if ((bool?)o["readOnlyHint"] == true)
        {
            flags.Add("read-only");
        }
        // Spec defaults: destructive and open-world are true unless stated, for tools that are not read-only.
        if ((bool?)o["readOnlyHint"] != true && (bool?)o["destructiveHint"] != false)
        {
            flags.Add("destructive");
        }
        else if ((bool?)o["readOnlyHint"] != true)
        {
            flags.Add("modifies data");
        }

        if ((bool?)o["idempotentHint"] == true)
        {
            flags.Add("idempotent");
        }

        if ((bool?)o["openWorldHint"] != false)
        {
            flags.Add("open-world");
        }

        sb.Append("\nAnnotations: ").Append(string.Join(", ", flags)).Append('\n');
    }

    private static void Authorization(StringBuilder sb, JsonNode entry)
    {
        if (entry["authorization"] is not JsonObject a)
        {
            return;
        }

        List<string> parts = new List<string>();
        if (a["policies"] is JsonArray p)
        {
            parts.AddRange(p.Select(x => $"policy `{(string?)x}`"));
        }

        if (a["roles"] is JsonArray r)
        {
            parts.AddRange(r.Select(set => "role " + string.Join(" or ", ((JsonArray)set!).Select(x => $"`{(string?)x}`"))));
        }

        if ((bool?)a["custom"] == true)
        {
            parts.Add("custom requirements");
        }

        // A plain [Authorize] names nothing, and still turns anonymous callers away.
        sb.Append("\nRequires: ").Append(parts.Count > 0 ? string.Join("; ", parts) : "a signed-in user").Append('\n');
    }

    private const int MaxNesting = 6;

    /// <summary>
    /// A parameter table. Nested fields get their own rows under a path (<c>address.city</c>, <c>lines[].sku</c>,
    /// <c>prices.&lt;key&gt;.amount</c>, <c>discount (option 2).amount</c>), following <c>$ref</c>; a type that
    /// contains itself is marked recursive and not expanded again.
    /// </summary>
    private static void Parameters(StringBuilder sb, JsonNode? schema, JsonNode? root = null, string pointer = "#")
    {
        root ??= schema;
        if (schema is JsonObject { } top && top["allOf"] is JsonArray)
        {
            schema = Merge(top, pointer, root!, 0);
        }

        if (schema?["properties"] is not JsonObject { Count: > 0 })
        {
            sb.Append(schema is null ? "None.\n" : "None (" + TypeOf(schema, root ?? schema) + ").\n");
            return;
        }
        sb.Append("| Name | Type | Required | Description |\n|---|---|---|---|\n");
        Rows(sb, schema.AsObject(), root ?? schema, pointer, "", [pointer], 0);
    }

    private static void Rows(StringBuilder sb, JsonObject obj, JsonNode root, string pointer, string prefix, HashSet<string> path, int depth)
    {
        if (obj["properties"] is not JsonObject props)
        {
            return;
        }

        HashSet<string?> required = (obj["required"] as JsonArray)?.Select(x => (string?)x).ToHashSet() ?? [];
        foreach ((string? name, JsonNode? raw) in props)
        {
            string p = pointer + "/properties/" + name.Replace("~", "~0").Replace("/", "~1");
            (JsonNode? s, string? sp) = Follow(raw, p, root);
            string label = prefix + name;
            string? target = Target(s, sp, root);
            bool recursive = target is not null && path.Contains(target);
            sb.Append("| `").Append(label).Append("` | ").Append(Cell(TypeOf(raw, root) + (recursive ? " (recursive: " + RecursionLabel(target!, root) + ")" : ""))).Append(" | ")
              .Append(required.Contains(name) ? "yes" : "no").Append(" | ")
              .Append(Cell((string?)raw?["description"] ?? (string?)s?["description"])).Append(" |\n");
            if (!recursive && depth < MaxNesting)
            {
                Expand(sb, s, sp, root, label, path, depth + 1);
            }
        }
    }

    /// <summary>Rows for what sits inside a value: an object's fields, an array's items, a map's values, union options.</summary>
    private static void Expand(StringBuilder sb, JsonNode? s, string sp, JsonNode root, string label, HashSet<string> path, int depth)
    {
        (s, sp) = Single(s, sp, root);
        if (s is not JsonObject o || path.Contains(sp))
        {
            return;
        }

        path.Add(sp);
        if (o["properties"] is JsonObject { Count: > 0 })
        {
            Rows(sb, o, root, sp, label + ".", path, depth);
        }
        else if (o["items"] is JsonObject)
        {
            (JsonNode? it, string? ip) = Follow(o["items"], sp + "/items", root);
            Expand(sb, it, ip, root, label + "[]", path, depth);
        }
        else if (o["additionalProperties"] is JsonObject)
        {
            (JsonNode? v, string? vp) = Follow(o["additionalProperties"], sp + "/additionalProperties", root);
            Expand(sb, v, vp, root, label + ".<key>", path, depth);
        }
        else if (Variants(o, sp) is { } variants)
        {
            foreach ((JsonNode? v, string? vp, int i) in variants)
            {
                (JsonNode? r, string? rp) = Follow(v, vp, root);
                Expand(sb, r, rp, root, label + " (option " + (i + 1) + ")", path, depth);
            }
        }

        path.Remove(sp);
    }

    /// <summary>The object an array, map or nullable wraps, by pointer: what "recursive" is checked against.</summary>
    private static string? Target(JsonNode? s, string sp, JsonNode root)
    {
        for (int guard = 0; guard < 10; guard++)
        {
            (s, sp) = Single(s, sp, root);
            if (s is not JsonObject o)
            {
                return null;
            }

            if (o["properties"] is JsonObject || Variants(o, sp) is not null)
            {
                return sp;
            }

            if (o["items"] is JsonObject)
            {
                (s, sp) = Follow(o["items"], sp + "/items", root);
            }
            else if (o["additionalProperties"] is JsonObject)
            {
                (s, sp) = Follow(o["additionalProperties"], sp + "/additionalProperties", root);
            }
            else
            {
                return null;
            }
        }
        return null;
    }

    /// <summary><c>anyOf</c>/<c>oneOf</c> options other than <c>null</c>, when there are two or more.</summary>
    private static List<(JsonNode? Node, string Pointer, int Index)>? Variants(JsonObject o, string sp)
    {
        List<(JsonNode? Node, string Pointer)>? options = NonNullOptions(o, sp);
        return options is { Count: > 1 } ? options.Select((x, i) => (x.Node, x.Pointer, i)).ToList() : null;
    }

    /// <summary>Unwraps <c>anyOf: [X, null]</c> to X (after following any <c>$ref</c>).</summary>
    private static (JsonNode? Node, string Pointer) Single(JsonNode? s, string sp, JsonNode root)
    {
        if (s is JsonObject o && NonNullOptions(o, sp) is { Count: 1 } options)
        {
            return Follow(options[0].Node, options[0].Pointer, root);
        }

        return (s, sp);
    }

    private static List<(JsonNode? Node, string Pointer)>? NonNullOptions(JsonObject o, string sp)
    {
        foreach (string? key in new[] { "anyOf", "oneOf" })
        {
            if (o[key] is JsonArray a)
            {
                return a.Select((v, i) => (Node: v, Pointer: $"{sp}/{key}/{i}")).Where(x => !IsNullType(x.Node)).ToList();
            }
        }

        return null;
    }

    private static bool IsNullType(JsonNode? n) =>
        n?["type"] is JsonValue v && v.TryGetValue<string>(out string? t) && t == "null";

    /// <summary>
    /// Follows local <c>$ref</c>s (any <c>#</c> pointer, as the SDK emits <c>#/properties/x</c>) to the schema and its
    /// pointer, then merges <c>allOf</c>.
    /// </summary>
    private static (JsonNode? Node, string Pointer) Follow(JsonNode? node, string pointer, JsonNode root, int depth = 0)
    {
        for (int guard = 0; guard < 20 && (string?)node?["$ref"] is { } r && r.StartsWith('#'); guard++)
        {
            node = Resolve(node!, root);
            pointer = r;
        }
        if (node is JsonObject o && o["allOf"] is JsonArray && depth < MaxNesting)
        {
            node = Merge(o, pointer, root, depth);
        }

        return (node, pointer);
    }

    /// <summary>
    /// <c>allOf</c> as one schema: every part applies, so fields, required names and constraints add up; the
    /// schema's own keys win. A copy: the catalog itself is left as the SDK wrote it.
    /// </summary>
    private static JsonObject Merge(JsonObject o, string pointer, JsonNode root, int depth)
    {
        JsonObject merged = new JsonObject();
        JsonObject props = new JsonObject();
        List<string> required = new List<string>();
        void Add(JsonObject part, bool own)
        {
            foreach ((string? k, JsonNode? v) in part)
            {
                if (k == "allOf")
                {
                    continue;
                }

                if (k == "properties" && v is JsonObject ps)
                {
                    foreach ((string? name, JsonNode? p) in ps)
                    {
                        props[name] = p?.DeepClone();
                    }
                }
                else if (k == "required" && v is JsonArray rs)
                {
                    required.AddRange(rs.Select(x => (string?)x).OfType<string>().Where(x => !required.Contains(x)));
                }
                else if (own || !merged.ContainsKey(k))
                {
                    merged[k] = v?.DeepClone();
                }
            }
        }
        JsonArray parts = (JsonArray)o["allOf"]!;
        for (int i = 0; i < parts.Count; i++)
        {
            if (Follow(parts[i], pointer + "/allOf/" + i, root, depth + 1).Node is JsonObject part)
            {
                Add(part, own: false);
            }
        }

        Add(o, own: true);
        if (props.Count > 0)
        {
            merged["properties"] = props;
            if (!merged.ContainsKey("type"))
            {
                merged["type"] = "object";
            }
        }
        if (required.Count > 0)
        {
            merged["required"] = new JsonArray(required.Select(x => (JsonNode?)x).ToArray());
        }

        return merged;
    }

    /// <summary>
    /// What a recursive field repeats: a <c>$defs</c> name, the schema's title, else the field it first appeared
    /// as (<c>#/properties/category</c> → "same as `category`"). The SDK emits field pointers, not type names.
    /// </summary>
    private static string RecursionLabel(string pointer, JsonNode root)
    {
        List<string> parts = pointer.TrimStart('#').Split('/', StringSplitOptions.RemoveEmptyEntries)
            .Select(p => p.Replace("~1", "/").Replace("~0", "~")).ToList();
        if (parts.Count == 2 && parts[0] is "$defs" or "definitions")
        {
            return "`" + parts[1] + "`";
        }

        if ((string?)Resolve(new JsonObject { ["$ref"] = pointer }, root)?["title"] is { Length: > 0 } title)
        {
            return title;
        }

        while (parts.Count >= 2 && parts[^2] is "anyOf" or "oneOf")
        {
            parts.RemoveRange(parts.Count - 2, 2); // nullable wrapper
        }

        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.Count; i++)
        {
            string? next = i + 1 < parts.Count ? parts[i + 1] : null;
            switch (parts[i])
            {
                case "properties" when next is not null: sb.Append(sb.Length > 0 ? "." : "").Append(next); i++; break;
                case "items": sb.Append("[]"); break;
                case "additionalProperties": sb.Append(".<key>"); break;
                case "anyOf" or "oneOf" when int.TryParse(next, out int n): sb.Append(" (option ").Append(n + 1).Append(')'); i++; break;
                case "$defs" or "definitions" when next is not null: sb.Clear().Append(next); i++; break;
            }
        }
        return "same as " + (sb.Length > 0 ? "`" + sb + "`" : "the top level");
    }

    /// <summary>Follows one local <c>$ref</c> (<c>#</c>, <c>#/$defs/X</c>, <c>#/properties/x</c>, …) against the root schema.</summary>
    private static JsonNode? Resolve(JsonNode node, JsonNode root)
    {
        if ((string?)node["$ref"] is not { } r || !r.StartsWith('#'))
        {
            return node;
        }

        JsonNode? cur = root;
        foreach (string part in r[1..].Split('/', StringSplitOptions.RemoveEmptyEntries))
        {
            cur = cur?[part.Replace("~1", "/").Replace("~0", "~")];
        }

        return cur;
    }

    /// <summary>
    /// A short type label: a <c>$defs</c> reference by name, arrays "of", unions joined, otherwise the schema
    /// <c>type</c>. Other local references are resolved against <paramref name="root"/> when it's given.
    /// </summary>
    internal static string TypeOf(JsonNode? n, JsonNode? root = null, int depth = 0)
    {
        if (n is not JsonObject o)
        {
            return "any";
        }

        if ((string?)o["$ref"] is { } r)
        {
            bool named = r.StartsWith("#/$defs/", StringComparison.Ordinal) || r.StartsWith("#/definitions/", StringComparison.Ordinal);
            if (named || root is null || depth > 4 || Resolve(o, root) is not { } target)
            {
                return r == "#" ? "object" : r[(r.LastIndexOf('/') + 1)..];
            }

            return TypeOf(target, root, depth + 1);
        }
        if (o["allOf"] is JsonArray && depth <= 4)
        {
            return TypeOf(Merge(o, "#", root ?? o, depth), root ?? o, depth + 1);
        }

        if (o["enum"] is JsonArray e)
        {
            return "enum(" + string.Join(", ", e.Where(x => !Forbids(o["not"], x)).Select(x => x?.ToJsonString())) + ")";
        }

        foreach (string? key in new[] { "anyOf", "oneOf" })
        {
            if (o[key] is JsonArray u)
            {
                return string.Join(" | ", u.Select(x => TypeOf(x, root, depth + 1)).Distinct());
            }
        }

        string? t = o["type"] switch
        {
            JsonArray a => string.Join(" | ", a.Select(x => (string?)x)),
            { } x => (string?)x,
            _ => null,
        };
        if (t == "array")
        {
            return "array of " + TypeOf(o["items"], root, depth + 1);
        }

        if (t == "object" && o["additionalProperties"] is JsonObject ap)
        {
            return "map of " + TypeOf(ap, root, depth + 1);
        }

        return t ?? (o["properties"] is JsonObject ? "object" : "any");
    }

    /// <summary>Whether <c>not: { enum: […] }</c> or <c>not: { const: … }</c> rules <paramref name="value"/> out.</summary>
    private static bool Forbids(JsonNode? not, JsonNode? value) =>
        not is JsonObject n
        && (n["enum"] is JsonArray values
            ? values.Any(x => JsonNode.DeepEquals(x, value))
            : n.TryGetPropertyValue("const", out JsonNode? constant) && JsonNode.DeepEquals(constant, value));

    private static string Cell(string? text) =>
        (text ?? "").Replace("|", "\\|").Replace("\r", "").Replace("\n", " ").Trim();

    private static string OneLine(string text) => text.Replace("\r", "").Replace("\n", " ").Trim();

    private static string? Summary(JsonNode c) => (string?)c["docs"]?["description"];

    // ---- llms.txt ----

    public static string LlmsTxt(Source s)
    {
        JsonNode c = s.Catalog;
        StringBuilder sb = new StringBuilder();
        sb.Append("# ").Append(Title(c)).Append('\n');
        if (Summary(c) is { } summary)
        {
            sb.Append("\n> ").Append(OneLine(summary)).Append('\n');
        }

        sb.Append("\nMCP server over Streamable HTTP at ").Append(Endpoint(s)).Append(".\n");
        Incomplete(sb, c);
        sb.Append("\n## Docs\n\n- [Full reference](").Append(DocsUrl(s, "catalog.md")).Append("): every tool, prompt and resource with its parameters, in one file\n");
        sb.Append("- [Machine-readable catalog](").Append(DocsUrl(s, "catalog.json")).Append("): the same as JSON, as `tools/list` returns it\n");

        foreach (Kind kind in Kinds)
        {
            List(sb, s, kind);
        }

        return sb.ToString();
    }

    private static void List(StringBuilder sb, Source s, Kind kind)
    {
        if (s.Catalog[kind.Section] is not JsonArray { Count: > 0 })
        {
            return;
        }

        sb.Append("\n## ").Append(kind.Heading).Append("\n\n");
        foreach ((string name, JsonNode item) in Named(s.Catalog, kind))
        {
            JsonNode d = item["definition"]!;
            string? first = ((string?)d["description"] ?? "").Replace("\r", "").Split('\n').FirstOrDefault(l => l.Trim().Length > 0)?.Trim();
            sb.Append("- [").Append((string?)d["name"]).Append("](").Append(DocsUrl(s, FilePath(kind, name))).Append(')');
            if (first is not null)
            {
                sb.Append(": ").Append(first);
            }

            sb.Append('\n');
        }
    }

    // ---- server.json ----

    private const int MaxRegistryDescription = 100; // server.schema.json: description.maxLength

    [GeneratedRegex(@"\[([^\]]+)\]\([^)\s]+\)")]
    private static partial Regex MarkdownLink();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();

    /// <summary>
    /// The description as the registry takes it: plain text of at most 100 characters. A longer one keeps the
    /// sentences that fit, or is cut at a word.
    /// </summary>
    internal static string RegistryDescription(string markdown)
    {
        string text = MarkdownLink().Replace(markdown, "$1").Replace("**", "").Replace("`", "");
        text = Whitespace().Replace(text, " ").Trim();
        if (text.Length <= MaxRegistryDescription)
        {
            return text;
        }

        int sentence = text.LastIndexOf(". ", MaxRegistryDescription - 1, StringComparison.Ordinal);
        if (sentence > 0)
        {
            return text[..(sentence + 1)];
        }

        int word = text.LastIndexOf(' ', MaxRegistryDescription - 1);
        int end = word > 0 ? word : MaxRegistryDescription - 1;
        if (char.IsHighSurrogate(text[end - 1]))
        {
            end--;
        }

        return text[..end].TrimEnd(' ', ',', ';', ':', '.') + "…";
    }

    public static string ServerJson(Source s, string registryName)
    {
        JsonNode c = s.Catalog;
        JsonObject remote = new JsonObject { ["type"] = "streamable-http", ["url"] = Endpoint(s) };
        if ((string?)c["docs"]?["authHeader"] is { } header)
        {
            JsonObject h = new JsonObject { ["name"] = header };
            if ((string?)c["docs"]?["authPlaceholder"] is { } placeholder)
            {
                // Not "value": the registry's clients send that as it is and don't ask the user for theirs.
                h["placeholder"] = placeholder;
            }

            h["isSecret"] = true;
            h["isRequired"] = true;
            if ((string?)c["docs"]?["authHint"] is { } hint)
            {
                h["description"] = OneLine(hint);
            }

            remote["headers"] = new JsonArray(h);
        }

        JsonObject doc = new JsonObject
        {
            ["$schema"] = "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
            ["name"] = registryName,
            ["description"] = RegistryDescription(string.IsNullOrWhiteSpace(Summary(c)) ? Title(c) : Summary(c)!),
            ["version"] = (string?)c["server"]?["version"] ?? "0.0.0",
            ["remotes"] = new JsonArray(remote),
        };
        return doc.ToJsonString(new JsonSerializerOptions { WriteIndented = true }).ReplaceLineEndings("\n") + "\n";
    }
}
