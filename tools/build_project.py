"""
Assemble game/Ascend.json, the GDevelop 5 project, from:
  - data/game_data.json   every top-level table becomes a global variable (edit them in GDevelop),
  - src/*.js              the game systems: the external events "Systems", one JavaScript block per file,
  - game/assets/          sprites and fonts.
The external events "MyEvents" (your own GDevelop events) are kept from the existing project file.

Edited data or code in GDevelop? Run tools/sync_from_gdevelop.py first: this build refuses to overwrite
editor changes that are not synced (game/.build_stamp.json). See EDITING.md.

Run: python3 tools/build_project.py [--force]
"""
import glob
import json
import os
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sync_from_gdevelop as sync  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
GAME = os.path.join(ROOT, "game")
ASSETS = os.path.join(GAME, "assets")
PROJECT = os.path.join(GAME, "Ascend.json")
GAME_DATA = json.load(open(os.path.join(ROOT, "data", "game_data.json"), encoding="utf-8"))
_ns = uuid.UUID("6f1d2c3a-41e5-4b7a-9c0d-5e8f7a6b3c21")


def uid(key):
    return str(uuid.uuid5(_ns, key))


# ---------------------------------------------------------------- resources
def build_resources():
    res = []
    for f in sorted(glob.glob(os.path.join(ASSETS, "sprites", "*.png"))):
        n = os.path.basename(f)
        res.append({"file": "assets/sprites/" + n, "kind": "image", "metadata": "", "name": n, "smoothed": True,
                    "userAdded": True})
    for f in sorted(glob.glob(os.path.join(ASSETS, "fonts", "*.ttf"))):
        n = os.path.basename(f)
        res.append({"file": "assets/fonts/" + n, "kind": "font", "metadata": "", "name": n, "userAdded": True})
    return res


# ---------------------------------------------------------------- variables
def var(name, value):
    if isinstance(value, bool):
        return {"name": name, "type": "boolean", "value": value}
    if isinstance(value, (int, float)):
        return {"name": name, "type": "number", "value": value}
    if isinstance(value, str):
        return {"name": name, "type": "string", "value": value}
    if isinstance(value, list):
        return {"name": name, "type": "array", "children": [var_child(v) for v in value]}
    if isinstance(value, dict):
        return {"name": name, "type": "structure", "children": [var(k, v) for k, v in value.items()]}
    raise TypeError(value)


def var_child(value):
    v = var("", value)
    v.pop("name")
    return v


# ---------------------------------------------------------------- objects
def base_obj(name, type_):
    return {"assetStoreId": "", "name": name, "persistentUuid": uid("obj-" + name), "type": type_,
            "variables": [], "effects": [], "behaviors": []}


def sprite_frame(image, origin, center=None):
    return {"hasCustomCollisionMask": False, "image": image, "points": [],
            "originPoint": {"name": "origine", "x": origin[0], "y": origin[1]},
            "centerPoint": {"automatic": center is None, "name": "centre",
                            "x": (center or (0, 0))[0], "y": (center or (0, 0))[1]},
            "customCollisionMask": []}


def sprite_object(name, animations):
    """animations: [(name, image, origin, center or None)]. One frame each: the code drives everything."""
    o = base_obj(name, "Sprite")
    o.update({"adaptCollisionMaskAutomatically": False, "updateIfNotVisible": False, "animations": [
        {"name": an, "useMultipleDirections": False,
         "directions": [{"looping": False, "timeBetweenFrames": 1, "sprites": [sprite_frame(img, org, ctr)]}]}
        for an, img, org, ctr in animations]})
    return o


def painter_object(name):
    """A shape painter the code draws into every frame (absolute coordinates, cleared between frames)."""
    o = base_obj(name, "PrimitiveDrawing::Drawer")
    o.update({"fillColor": {"r": 255, "g": 255, "b": 255}, "outlineColor": {"r": 0, "g": 0, "b": 0},
              "fillOpacity": 255, "outlineOpacity": 255, "outlineSize": 0, "absoluteCoordinates": True,
              "clearBetweenFrames": True, "antialiasing": "medium"})
    return o


def text_object(name, font, size=32):
    o = base_obj(name, "TextObject::Text")
    o.update({"bold": False, "italic": False, "smoothed": True, "underlined": False, "string": "Text", "font": font,
              "textAlignment": "left", "characterSize": size, "color": {"r": 255, "g": 255, "b": 255},
              "content": {"bold": False, "isOutlineEnabled": False, "isShadowEnabled": False, "italic": False,
                          "outlineColor": "20;16;30", "outlineThickness": 4, "shadowAngle": 90, "shadowBlurRadius": 0,
                          "shadowColor": "0;0;0", "shadowDistance": 3, "shadowOpacity": 160, "smoothed": True,
                          "underlined": False, "text": "Text", "font": font, "textAlignment": "left",
                          "verticalTextAlignment": "top", "characterSize": size, "lineHeight": 0,
                          "color": "255;255;255"}})
    return o


# The pieces: animation name = piece id (data Pieces[].Id), image, origin (centre).
PIECE_ART = [("ramp", "piece_ramp.png", (64, 9)), ("pad", "piece_pad.png", (50, 50)),
             ("bumper", "piece_bumper.png", (30, 30)), ("booster", "piece_booster.png", (36, 36)),
             ("fan", "piece_fan.png", (50, 50)), ("cannon", "piece_cannon.png", (50, 50))]


def build_objects():
    return [
        painter_object("SkyPaint"),
        painter_object("WorldPaint"),
        painter_object("UiPaint"),
        sprite_object("Piece", [(n, img, org, None) for n, img, org in PIECE_ART]),
        # One animation per ball skin (data Skins.Balls[].Id), drawn in ball_<id>.png.
        sprite_object("Ball", [(b["Id"], "ball_%s.png" % b["Id"], (20, 20), None)
                               for b in GAME_DATA["Skins"]["Balls"]]),
        sprite_object("Star", [("", "star.png", (26, 26), None)]),
        sprite_object("Launcher", [("base", "launcher_base.png", (42, 30), None),
                                   ("barrel", "launcher_barrel.png", (15, 46), (15, 46))]),
        text_object("UiText", "Fredoka-SemiBold.ttf"),
    ]


# ---------------------------------------------------------------- events
SRC_MARK = "SOURCE FILE: "


def comment(text):
    return {"type": "BuiltinCommonInstructions::Comment",
            "color": {"b": 109, "g": 230, "r": 255, "textB": 0, "textG": 0, "textR": 0}, "comment": text}


def js_event(code):
    return {"type": "BuiltinCommonInstructions::JsCode", "inlineCode": code, "parameterObjects": "",
            "useStrict": True, "eventsSheetExpanded": False}


def link(target):
    return {"type": "BuiltinCommonInstructions::Link", "include": {"includeConfig": 0}, "target": target}


def systems_events():
    out = [comment("ASCEND GAME SYSTEMS.\nEach JavaScript block below is one source file (src/*.js). You can edit "
                   "them here; then run tools/sync_from_gdevelop.py so the repository gets your changes.")]
    for f in sorted(glob.glob(os.path.join(ROOT, "src", "*.js"))):
        out.append(comment(SRC_MARK + "src/" + os.path.basename(f)))
        out.append(js_event(open(f, encoding="utf-8").read()))
    return out


MY_EVENTS_INTRO = ("YOUR EVENTS (kept when the project is rebuilt).\n"
                   "Add your own GDevelop events here: they run every frame, after the game update.")


def existing_project():
    if not os.path.exists(PROJECT):
        return None
    try:
        return json.load(open(PROJECT, encoding="utf-8"))
    except ValueError:
        return None


def existing_external(old, name):
    for e in (old or {}).get("externalEvents", []):
        if e.get("name") == name:
            return e.get("events")
    return None


def scene_events():
    return [
        comment("ASCEND — the game scene.\nGame data (pieces, upgrades, balance) is in the project's global "
                "variables. The game systems are in the external events \"Systems\"."),
        {"type": "BuiltinCommonInstructions::Standard",
         "conditions": [{"type": {"value": "SceneJustBegins"}, "parameters": [""]}],
         "actions": [], "events": [
             link("Systems"),
             js_event("// Start the game once every system above is defined.\n"
                      "runtimeScene.__ascend = new gdjs.Ascend.Game(runtimeScene);\n")]},
        comment("Every frame: input, physics, drawing. Then your own events (external events \"MyEvents\")."),
        js_event("const game = runtimeScene.__ascend;\nif (game) game.update();\n"),
        link("MyEvents"),
    ]


def layer(name, visible=True):
    return {"ambientLightColorB": 200, "ambientLightColorG": 200, "ambientLightColorR": 200,
            "camera2DPlaneMaxDrawingDistance": 5000, "camera3DFarPlaneDistance": 10000,
            "camera3DFieldOfView": 45, "camera3DNearPlaneDistance": 3, "cameraType": "",
            "followBaseLayerCamera": False, "isLightingLayer": False, "isLocked": False, "name": name,
            "renderingType": "2d", "visibility": visible,
            "cameras": [{"defaultSize": True, "defaultViewport": True, "height": 0, "viewportBottom": 1,
                         "viewportLeft": 0, "viewportRight": 1, "viewportTop": 0, "width": 0}],
            "effects": []}


def scene_json(name, objects):
    return {
        "b": 38, "v": 22, "r": 14,
        "disableInputWhenNotFocused": True, "mangledName": name, "name": name,
        "standardSortMethod": True, "stopSoundsOnStartup": True, "title": "",
        "uiSettings": {"grid": False, "gridType": "rectangular", "gridWidth": 32, "gridHeight": 32, "gridDepth": 32,
                       "gridOffsetX": 0, "gridOffsetY": 0, "gridOffsetZ": 0, "gridColor": 10401023, "gridAlpha": 0.8,
                       "snap": False, "zoomFactor": 0.6, "windowMask": False, "selectedLayer": "",
                       "gameEditorMode": "instances-editor"},
        "objectsGroups": [], "variables": [], "instances": [], "objects": objects,
        "objectsFolderStructure": {"folderName": "__ROOT", "children": [{"objectName": o["name"]} for o in objects]},
        "events": scene_events(), "layers": [layer("Sky"), layer(""), layer("UI")], "behaviorsSharedData": [],
    }


def build():
    old = existing_project()
    objects = build_objects()
    project = {
        "firstLayout": "Game",
        "gdVersion": {"build": 285, "major": 5, "minor": 6, "revision": 0},
        "properties": {
            "adaptGameResolutionAtRuntime": True, "antialiasingMode": "MSAA", "antialisingEnabledOnMobile": False,
            "folderProject": False, "orientation": "portrait", "packageName": "com.lonewolfproduction.ascend",
            "pixelsRounding": False, "projectUuid": uid("project"), "scaleMode": "linear",
            "sizeOnStartupMode": "adaptWidth", "templateSlug": "", "useDeprecatedZeroAsDefaultStringVariable": False,
            "version": "0.1.0", "name": "Ascend",
            "description": "Build a contraption of ramps, pads and cannons, then watch it fling the ball sky-high.",
            "author": "", "windowWidth": 720, "windowHeight": 1280, "latestCompilationDirectory": "",
            "maxFPS": 60, "minFPS": 20, "verticalSync": False, "platformSpecificAssets": {},
            "loadingScreen": {"backgroundColor": 0x0e1226, "backgroundFadeInDuration": 0.2,
                              "backgroundImageResourceName": "", "gdevelopLogoStyle": "light",
                              "logoAndProgressFadeInDuration": 0.2, "logoAndProgressLogoFadeInDelay": 0.2,
                              "minDuration": 1, "progressBarColor": 0xffcf33, "progressBarHeight": 16,
                              "progressBarMaxWidth": 300, "progressBarMinWidth": 40,
                              "progressBarWidthPercent": 40, "showGDevelopSplash": True, "showProgressBar": True},
            "watermark": {"placement": "bottom-left", "showWatermark": False},
            "authorIds": [], "authorUsernames": [], "categories": ["casual"], "playableDevices": ["mobile"],
            "extensionProperties": [], "platforms": [{"name": "GDevelop JS platform"}],
            "currentPlatform": "GDevelop JS platform",
        },
        "resources": {"resources": build_resources()},
        "objects": [], "objectsFolderStructure": {"folderName": "__ROOT", "children": []}, "objectsGroups": [],
        "variables": [var(k, v) for k, v in GAME_DATA.items() if not k.startswith("_")],
        "layouts": [scene_json("Game", objects)],
        "externalEvents": [
            {"associatedLayout": "Game", "lastChangeTimeStamp": 0, "name": "Systems", "events": systems_events()},
            {"associatedLayout": "Game", "lastChangeTimeStamp": 0, "name": "MyEvents",
             "events": existing_external(old, "MyEvents") or [comment(MY_EVENTS_INTRO)]},
        ],
        "tests": [], "eventsFunctionsExtensions": (old or {}).get("eventsFunctionsExtensions", []),
        "externalLayouts": [],
    }
    with open(PROJECT, "w", encoding="utf-8") as f:
        json.dump(project, f, indent=1, ensure_ascii=False)
    sync.write_stamp(project)
    print("Wrote", os.path.relpath(PROJECT, ROOT), "objects:", len(objects),
          "resources:", len(project["resources"]["resources"]))


if __name__ == "__main__":
    if sync.edited_since_build() and "--force" not in sys.argv:
        print("game/Ascend.json was changed in GDevelop since the last build.\n"
              "Run  python3 tools/sync_from_gdevelop.py  first to keep those changes,\n"
              "or   python3 tools/build_project.py --force  to throw them away.")
        sys.exit(1)
    build()
