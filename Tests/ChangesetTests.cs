using Newtonsoft.Json.Linq;
using SwarmUI.WebAPI;
using Xunit;
using static SwarmUI.Builtin_GridGeneratorExtension.GridGeneratorExtension;

namespace GridTweaks.Tests;

public partial class RunningGridTests
{
    private string GalleryFolder(JObject state) => Path.GetDirectoryName(Path.Combine(temporary, ((string)state["summary"]["url"])["Output/".Length..]));

    private static JObject ViewerMetadata(string folder) => JObject.Parse(File.ReadAllText(Path.Combine(folder, "similarity-data.js"))
        ["window.runningGridSimilarityData = ".Length..].TrimEnd(';'));

    private static JObject ExampleChangeset(JObject state, string fingerprint)
    {
        var doc = state["gallery"].ToObject<RunningGridDocument>();
        return new JObject
        {
            ["format"] = "gridtweaks-changeset", ["version"] = 1, ["galleryId"] = doc.Id, ["axesFingerprint"] = fingerprint,
            ["remove"] = new JArray(
                new JObject { ["axis"] = "axis0", ["values"] = new JArray(RunningGridDocument.Segment(doc.Axes[0].Values[0])) },
                new JObject { ["axis"] = "axis1", ["values"] = new JArray(), ["markedValues"] = new JArray(RunningGridDocument.Segment(doc.Axes[1].Values[0])) })
        };
    }

    [Fact]
    public async Task ChangesetPreviewsAndRemovesUnionAcrossAxesIncludingOldRevisionsAndSidecars()
    {
        string id = await Capture();
        JObject state = await Run(id);
        string folder = GalleryFolder(state);
        JObject meta = ViewerMetadata(folder);
        Assert.Equal(id, (string)meta["galleryId"]);
        JObject request = ExampleChangeset(state, (string)meta["axesFingerprint"]);
        var doc = state["gallery"].ToObject<RunningGridDocument>();
        string column = RunningGridDocument.Segment(doc.Axes[0].Values[0]), row = RunningGridDocument.Segment(doc.Axes[1].Values[0]);
        string oldFolder = Path.Combine(folder, column.Replace("_initial", "_" + Guid.NewGuid().ToString("N")));
        Directory.CreateDirectory(oldFolder);
        string obsolete = Path.Combine(oldFolder, row + ".webp");
        File.WriteAllText(obsolete, "old image");
        string sidecar = Path.Combine(folder, column, row + ".metadata.js");
        File.WriteAllText(sidecar, "old metadata");
        string keep = Path.Combine(folder, column, "notes.txt");
        File.WriteAllText(keep, "unrelated");
        string json = request.ToString();
        JObject preview = await GridTweaksExtension.RunningGridPreviewChanges(session, id, json);
        Assert.Null(preview["error"]);
        Assert.Equal(14, (int)preview["images"]); // 12 images in one column + the other image in the row + one older revision.
        Assert.Equal(11, (int)preview["remainingCells"]);
        Assert.Equal(new[] {doc.Axes[0].Title, doc.Axes[1].Title}, preview["axes"].Select(a => (string)a["title"]));
        Assert.Equal(doc.Axes[1].Values[0].Title, (string)preview["axes"][1]["values"].Single());
        Assert.True(File.Exists(obsolete));
        Assert.Equal(24, (int)(await Read(id))["summary"]["completed"]);

        JObject rejected = await GridTweaksExtension.RunningGridApplyChanges(session, id, json, "wrong");
        Assert.NotNull(rejected["error"]);
        Assert.True(File.Exists(sidecar));
        Assert.True((bool)(await GridTweaksExtension.RunningGridApplyChanges(session, id, json, (string)preview["previewToken"]))["success"]);
        JObject after = await Read(id);
        Assert.True(File.Exists(keep));
        Assert.False(File.Exists(obsolete));
        Assert.False(File.Exists(sidecar));
        Assert.Equal(11, (int)after["summary"]["completed"]);
        var remaining = doc.Completed.Keys.Where(stem => !stem.StartsWith(column + "/") && !stem.EndsWith("/" + row)).Order().ToArray();
        foreach (string name in new[] { "Completed", "CellVersions", "CellSettings" })
        {
            Assert.Equal(remaining, ((JObject)after["gallery"][name]).Properties().Select(p => p.Name).Order());
        }
        Assert.All(remaining, stem => Assert.True(File.Exists(Path.Combine(folder, stem + "." + doc.Completed[stem]))));
        string published = File.ReadAllText(Path.Combine(folder, "data.js"));
        Assert.DoesNotContain(column, published);
        Assert.DoesNotContain(row, published);
        Assert.NotEqual((string)meta["axesFingerprint"], (string)ViewerMetadata(folder)["axesFingerprint"]);
        Assert.NotNull((await GridTweaksExtension.RunningGridApplyChanges(session, id, json, (string)preview["previewToken"]))["error"]);
        await Run(id);
        Assert.Equal(24, generated.Count);
    }

    [Fact]
    public async Task FileChangesInvalidatePreviewAndIncompleteOrForeignRequestsCannotDelete()
    {
        string id = await Capture();
        JObject state = await Run(id);
        string folder = GalleryFolder(state);
        JObject request = ExampleChangeset(state, (string)ViewerMetadata(folder)["axesFingerprint"]);
        JObject preview = await GridTweaksExtension.RunningGridPreviewChanges(session, id, request.ToString());
        string key = (string)request["remove"][0]["values"][0];
        string file = Directory.GetFiles(Path.Combine(folder, key)).First();
        File.AppendAllText(file, "changed");
        JObject result = await GridTweaksExtension.RunningGridApplyChanges(session, id, request.ToString(), (string)preview["previewToken"]);
        Assert.Contains("out of date", (string)result["error"]);
        foreach (string invalid in new[] { "{}", "[]", "bad", "{'format':{}}", request.ToString().Replace(id, Guid.NewGuid().ToString("N")),
            request.ToString().Replace(key, "../elsewhere"), request.ToString().Replace((string)request["axesFingerprint"], "older") })
        {
            Assert.NotNull((await GridTweaksExtension.RunningGridPreviewChanges(session, id, invalid))["error"]);
        }
        session.User.CalculatedRole.Data.PermissionFlags = [PermSaveGrids.ID];
        Assert.Contains("permission", (string)(await GridTweaksExtension.RunningGridApplyChanges(session, id, request.ToString(), (string)preview["previewToken"]))["error"]);
        Assert.True(File.Exists(file));
        Assert.Equal(24, (int)(await Read(id))["summary"]["completed"]);
    }

    [Fact]
    public async Task PublicationFailureKeepsMembershipAndImagesForRetry()
    {
        string id = await Capture();
        JObject state = await Run(id);
        string folder = GalleryFolder(state);
        string json = ExampleChangeset(state, (string)ViewerMetadata(folder)["axesFingerprint"]).ToString();
        JObject preview = await GridTweaksExtension.RunningGridPreviewChanges(session, id, json);
        string blocked = Path.Combine(folder, "index.html.tmp");
        Directory.CreateDirectory(blocked);
        JObject result = await GridTweaksExtension.RunningGridApplyChanges(session, id, json, (string)preview["previewToken"]);
        Assert.NotNull(result["error"]);
        Assert.True(JToken.DeepEquals(state["gallery"]["Axes"], (await Read(id))["gallery"]["Axes"]));
        Assert.Equal(24, ((JObject)(await Read(id))["gallery"]["Completed"]).Count);
        Assert.All(((JObject)state["gallery"]["Completed"]).Properties(), cell =>
            Assert.True(File.Exists(Path.Combine(folder, $"{cell.Name}.{cell.Value}"))));
        Directory.Delete(blocked);
        preview = await GridTweaksExtension.RunningGridPreviewChanges(session, id, json);
        Assert.True((bool)(await GridTweaksExtension.RunningGridApplyChanges(session, id, json, (string)preview["previewToken"]))["success"]);
    }

    [Fact]
    public async Task ApplyingRemovalOfEveryFixedAxisValuePublishesAnEmptyGallery()
    {
        string id = await Capture();
        JObject state = await Run(id);
        var doc = state["gallery"].ToObject<RunningGridDocument>();
        var request = ExampleChangeset(state, "");
        request["remove"] = new JArray(new JObject { ["axis"] = "axis1",
            ["values"] = new JArray(doc.Axes[1].Values.Select(RunningGridDocument.Segment)) });
        string json = request.ToString();
        JObject preview = await GridTweaksExtension.RunningGridPreviewChanges(session, id, json);
        Assert.Equal(0, (int)preview["remainingCells"]);
        Assert.Equal(24, (int)preview["images"]);
        Assert.True((bool)(await GridTweaksExtension.RunningGridApplyChanges(session, id, json, (string)preview["previewToken"]))["success"]);
        Assert.Contains("empty fixed axis", File.ReadAllText(Path.Combine(GalleryFolder(state), "index.html")));
    }
}
