using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SwarmUI.Accounts;
using SwarmUI.Core;
using SwarmUI.Media;
using SwarmUI.Utils;
using SwarmUI.WebAPI;
using System.IO;
using System.Security.Cryptography;

namespace GridTweaks;

public partial class GridTweaksExtension
{
    private sealed record RemovalFile(FileInfo File, bool IsMedia);

    private sealed record RemovalPlan(HashSet<string>[] ValueIds, JArray Axes, List<RemovalFile> Files, long RemainingCells)
    {
        public bool Matches(string[] parts)
        {
            if (parts.Length != ValueIds.Length)
            {
                return false;
            }
            for (int i = 0; i < parts.Length; i++)
            {
                int end = parts[i].IndexOf('_');
                if (end > 1 && parts[i][0] == 'v' && ValueIds[i].Contains(parts[i][1..end]))
                {
                    return true;
                }
            }
            return false;
        }
    }

    // Stream large galleries into the digest without constructing a second copy of the cell inventory.
    private static string HashJson(object data, HashAlgorithm algorithm)
    {
        using (algorithm)
        {
            using CryptoStream stream = new(Stream.Null, algorithm, CryptoStreamMode.Write);
            using (StreamWriter writer = new(stream, new UTF8Encoding(false), 4096, leaveOpen: true))
            {
                JsonSerializer.CreateDefault().Serialize(writer, data);
            }
            stream.FlushFinalBlock();
            return Convert.ToHexString(algorithm.Hash);
        }
    }

    private static string GalleryFingerprint(RunningGridDocument doc) => HashJson(new
    {
        doc.Id,
        axes = doc.Axes.Select(axis => new { axis.Mode, values = axis.Values.OrderBy(v => v.Id, StringComparer.Ordinal)
            .Select(v => new { v.Id, v.Revision, v.Skip }) }),
        cells = doc.Completed.OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => new { p.Key, p.Value, version = doc.CellVersions.GetValueOrDefault(p.Key) })
    }, SHA256.Create());

    private static HashSet<string>[] ParseChangeset(RunningGridDocument doc, string changeset, string fingerprint)
    {
        JObject request;
        try
        {
            request = JObject.Parse(changeset ?? "", new JsonLoadSettings { DuplicatePropertyNameHandling = DuplicatePropertyNameHandling.Error });
        }
        catch (JsonException)
        {
            throw new SwarmUserErrorException("Paste the complete JSON changeset copied from the gallery.");
        }
        if (!JToken.DeepEquals(request["format"], new JValue("gridtweaks-changeset")) || request["version"]?.Type != JTokenType.Integer
            || request["version"].ToString() != "1" || request["remove"] is not JArray { Count: > 0 } removals)
        {
            throw new SwarmUserErrorException("Expected a version 1 Grid Tweaks changeset with axis values to remove.");
        }
        if (!JToken.DeepEquals(request["galleryId"], new JValue(doc.Id)))
        {
            throw new SwarmUserErrorException("This changeset belongs to a different gallery. Select its gallery and preview again.");
        }
        HashSet<string>[] selected = doc.Axes.Select(_ => new HashSet<string>(StringComparer.Ordinal)).ToArray();
        string[] axisNames = Enumerable.Range(0, doc.Axes.Count).Select(i => $"axis{i}").ToArray();
        foreach (JToken entry in removals)
        {
            if (entry is not JObject group || group["axis"]?.Type != JTokenType.String || group["values"] is not JArray values
                || group["markedValues"] is not (null or JArray))
            {
                throw new SwarmUserErrorException("Each removal needs a gallery axis and its exported value keys.");
            }
            int index = Array.IndexOf(axisNames, (string)group["axis"]);
            if (index < 0 || selected[index].Count != 0)
            {
                throw new SwarmUserErrorException("Unknown or repeated changeset axis. Copy a fresh changeset from the gallery.");
            }
            JArray marked = group["markedValues"] as JArray ?? [];
            if (marked.Count > 0 && !JToken.DeepEquals(request["axesFingerprint"], new JValue(fingerprint)))
            {
                throw new SwarmUserErrorException("The gallery has changed since these images were marked. Refresh the gallery page, review your marks, and copy a new changeset.");
            }
            Dictionary<string, RunningGridValue> current = doc.Axes[index].Values.ToDictionary(RunningGridDocument.Segment);
            foreach (JToken key in values.Concat(marked))
            {
                if (key.Type != JTokenType.String || !current.TryGetValue((string)key, out RunningGridValue value) || !selected[index].Add(value.Id))
                {
                    throw new SwarmUserErrorException("Unknown, outdated or repeated axis value. Reload the gallery and copy a fresh changeset.");
                }
            }
            if (selected[index].Count == 0)
            {
                throw new SwarmUserErrorException("The changeset contains an empty removal.");
            }
        }
        return selected;
    }

    private static void RequireRemovalPermission(Session session)
    {
        if (!session.User.HasPermission(Permissions.UserDeleteImage))
        {
            throw new SwarmUserErrorException("Deleting gallery results requires the User Delete Image permission.");
        }
        if (Program.NoPersist || !session.User.MayCreateSessions)
        {
            throw new SwarmUserErrorException("Deleting gallery results requires persistent user storage.");
        }
    }

    private static RemovalPlan PlanRemoval(Session session, RunningGridDocument doc, HashSet<string>[] ids)
    {
        JArray groups = [];
        long remaining = 1;
        for (int i = 0; i < ids.Length; i++)
        {
            RunningGridAxis axis = doc.Axes[i];
            remaining *= axis.Values.Count(v => !v.Skip && !ids[i].Contains(v.Id));
            if (ids[i].Count > 0)
            {
                groups.Add(new JObject { ["title"] = axis.Title,
                    ["values"] = new JArray(axis.Values.Where(v => ids[i].Contains(v.Id)).Select(v => v.Title)) });
            }
        }
        RemovalPlan plan = new(ids, groups, [], remaining);
        string folder = Folder(session, doc);
        CheckDeleteDirectory(session.User.OutputDirectory, folder);
        if (!Directory.Exists(folder))
        {
            return plan;
        }
        EnumerationOptions options = new() { RecurseSubdirectories = true, MaxRecursionDepth = ids.Length - 1,
            AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = false };
        foreach (FileInfo file in new DirectoryInfo(folder).EnumerateFiles("*", options))
        {
            string relative = Path.GetRelativePath(folder, file.FullName).Replace(Path.DirectorySeparatorChar, '/');
            int extensionStart = relative.IndexOf('.', relative.LastIndexOf('/') + 1);
            if (extensionStart < 0)
            {
                continue;
            }
            string stem = relative[..extensionStart];
            string[] parts = stem.Split('/');
            if (!plan.Matches(parts) || !parts.All(IsCellSegment))
            {
                continue;
            }
            string suffix = relative[(extensionStart + 1)..];
            bool media = MediaType.TypesByExtension.ContainsKey(suffix) || doc.Completed.GetValueOrDefault(stem) == suffix;
            if (media || suffix is "metadata.js" or "swarmpreview.jpg" or "swarmpreview.webp")
            {
                plan.Files.Add(new(file, media));
            }
        }
        return plan;
    }

    private static bool IsCellSegment(string part)
    {
        // RunningGridValue revisions are initially "initial", then a GUID after a model changes.
        return part.Length > 66 && part[0] == 'v' && part[65] == '_' && part.AsSpan(1, 64).IndexOfAnyExcept("0123456789abcdefABCDEF") < 0
            && (part[66..] == "initial" || Guid.TryParseExact(part.AsSpan(66), "N", out _));
    }

    private static string PreviewToken(GalleryGate gate, string fingerprint, RemovalPlan plan) => HashJson(new
    {
        fingerprint,
        ids = plan.ValueIds.Select(ids => ids.Order(StringComparer.Ordinal)),
        files = plan.Files.OrderBy(entry => entry.File.FullName, StringComparer.Ordinal).Select(entry =>
            new { entry.File.FullName, entry.File.Length, entry.File.LastWriteTimeUtc })
    }, new HMACSHA256(gate.RemovalPreviewKey));

    private static void ApplyRemoval(Session session, GalleryGate gate, RunningGridDocument doc, RemovalPlan plan)
    {
        for (int i = 0; i < doc.Axes.Count; i++)
        {
            doc.Axes[i].Values.RemoveAll(v => plan.ValueIds[i].Contains(v.Id));
        }
        foreach (string stem in doc.Completed.Keys.Union(doc.CellSettings.Keys).Union(doc.CellVersions.Keys)
            .Where(stem => plan.Matches(stem.Split('/'))).ToArray())
        {
            doc.RemoveCell(stem);
        }
        var grid = BuildGrid(session, doc);
        string folder = Folder(session, doc);
        try
        {
            // Prepare the new page before unlinking outputs. Keep membership in persistent storage
            // until cleanup succeeds so a failed operation can be previewed and retried.
            Publish(session, doc, grid);
            WriteAtomic(Path.Combine(folder, "last.js"), "window.lastUpdated = [];");
            foreach (RemovalFile entry in plan.Files)
            {
                string path = entry.File.FullName;
                string metadataFolder = Program.ServerSettings.Metadata.ImageMetadataPerFolder ? entry.File.DirectoryName : Program.DataDir;
                if (entry.IsMedia && (OutputMetadataTracker.Databases.ContainsKey(metadataFolder) || File.Exists(Path.Combine(metadataFolder, "swarm_metadata.ldb"))))
                {
                    OutputMetadataTracker.RemoveMetadataFor(path.Replace('\\', '/'));
                }
                File.Delete(path);
            }
            Save(session, doc);
        }
        catch (Exception error)
        {
            // Reconcile any completed deletions against the saved membership. A later generation
            // can fill missing cells, and the management UI can retry the remaining removals.
            try
            {
                RunningGridDocument saved = Load(session, doc.Id);
                foreach ((string stem, string ext) in saved.Completed.ToArray())
                {
                    if (plan.Matches(stem.Split('/')) && !File.Exists(Path.Combine(folder, $"{stem}.{ext}")))
                    {
                        saved.RemoveCell(stem);
                    }
                }
                Save(session, saved);
                Publish(session, saved, BuildGrid(session, saved));
            }
            catch (Exception recovery)
            {
                Logs.Error($"Running Grid {doc.Id} could not restore its published page: {recovery.Message}");
            }
            Logs.Error($"Running Grid {doc.Id} could not apply removals: {error.Message}");
            throw new SwarmUserErrorException("Could not finish applying the changes. Check the server log, then refresh the gallery and preview the remaining removals.");
        }
        gate.RemovalPreviewKey = RandomNumberGenerator.GetBytes(32);
        gate.RunId = "";
        gate.Outputs.Clear();
        gate.Progress.Clear();
        gate.FinishedBatches.Clear();
    }

    [API.APIDescription("Previews the saved images and axis values selected by a static gallery changeset.", "{axes, images, remainingCells, previewToken}")]
    public static Task<JObject> RunningGridPreviewChanges(Session session,
        [API.APIParameter("Selected running gallery ID.")] string id,
        [API.APIParameter("Versioned JSON copied from the static gallery.")] string changeset)
        => ReviewChanges(session, id, changeset, null, false);

    [API.APIDescription("Applies an approved preview to an idle gallery and republishes it.", "{success: true}")]
    public static Task<JObject> RunningGridApplyChanges(Session session,
        [API.APIParameter("Selected running gallery ID.")] string id,
        [API.APIParameter("Versioned JSON copied from the static gallery.")] string changeset,
        [API.APIParameter("Token returned with this preview.")] string previewToken)
        => ReviewChanges(session, id, changeset, previewToken, true);

    private static Task<JObject> ReviewChanges(Session session, string id, string changeset, string token, bool apply) => Respond(() =>
    {
        RequireRemovalPermission(session);
        GalleryGate gate = Gate(session, id);
        lock (gate)
        {
            RequireIdle(gate);
            RunningGridDocument doc = Load(session, id);
            string fingerprint = GalleryFingerprint(doc);
            HashSet<string>[] ids = ParseChangeset(doc, changeset, fingerprint);
            try
            {
                RemovalPlan plan = PlanRemoval(session, doc, ids);
                string currentToken = PreviewToken(gate, fingerprint, plan);
                if (!apply)
                {
                    return new JObject { ["axes"] = plan.Axes, ["images"] = plan.Files.Count(entry => entry.IsMedia),
                        ["remainingCells"] = plan.RemainingCells, ["previewToken"] = currentToken };
                }
                if (token != currentToken)
                {
                    throw new SwarmUserErrorException("This preview is out of date. Preview the changes again before applying.");
                }
                ApplyRemoval(session, gate, doc, plan);
                return new JObject { ["success"] = true };
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                Logs.Error($"Running Grid {doc.Id} could not finish the changeset: {ex.Message}");
                throw new SwarmUserErrorException("Could not finish accessing the gallery files. Check the server log, then preview again and retry.");
            }
        }
    });
}
