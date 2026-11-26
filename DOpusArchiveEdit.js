/*
# DOpusArchiveEdit
Directory Opus script add-in that watches files opened from archives and offers to save modified files back into the original archive.

Directory Opus lets you open any archive like a folder, but when you open a file from there and edit it, DOpus doesn't save it back to the archive; the edited file just stays in Temp.
This script allows you to save the edited file back into the original archive seamlessly.

The script intercepts double-clicks on files inside archives. It extracts the selected archive member to a private temporary working copy, opens that copy through the normal Directory Opus file-type action, and watches the temporary file for modifications.
When a stable change is detected, the user is asked whether the new version should be written back into the original archive.

Author: CYTEKU  
License: BSD Zero Clause License (0BSD) - do whatever you want, I don't care.


Installation

Method 1: Manual
1. Save the code as `DOpusArchiveEdit.js` (in UTF-8 with BOM) to:
   `C:\Users\USERNAME\AppData\Roaming\GPSoftware\Directory Opus\Script AddIns`
   (Simply enter /scripts into the Location Bar).
2. Restart Directory Opus.
   
Method 2: Through DOpus UI
1. Save the script file with the `.js` extension (in UTF-8 with BOM).
2. In Directory Opus, open Script Management. You can open it from the **Settings** menu, or use the command `Prefs SCRIPTS`.
3. Install the script using the **Install** command and select this `.js` file. You can also simply drag and drop the script file onto the Script Management window.
4. Make sure the script is enabled in the script list.
5. The script will initialize automatically. No toolbar button or manual command is required.

---

This script was made for Directory Opus 13+ for Windows. I have no idea if it works on other systems.

The script has 2 built-in languages: EN and RU. It selects between them using the current Directory Opus interface language. SAVE IN UTF-8 WITH BOM for proper Non-ASCII letters!

If you want to translate the dialog boxes into any other language, just ask any AI to add your language to the script's language block - it's very simple.


Design

1. A normal double-click on a file inside an archive is handled by `OnDoubleClick()`. `GetArchiveInfo()` identifies the physical archive and normalized inner member path.
2. An existing task is reused when the same archive member is opened again. Member-path matching is case-sensitive; if the previous temporary file is gone, its watcher and task state are removed before a new working copy is created.
3. Otherwise, the member is copied into a unique `DAE_<timestamp>_<counter>[_attempt]` task folder under `%TEMP%\DOpusArchiveEdit`, opened with `FileType ACTION=open`, and registered with `FSUtil.WatchChanges()` using the `isw` flags.
4. Filesystem events are triggers. The quick signature consists of file size and last-write time. If it is unchanged, the event is ignored; if it changes, the script waits for the file to settle and calculates SHA-256.
5. The new hash is compared with the previously accepted hash. If the content is unchanged, the new metadata signature is acknowledged without showing a dialog. If the content differs, a confirmation dialog is shown. The hash is checked only after a quick-signature change; it is not an independent content-polling mechanism.
6. **Yes** writes the current stable version back with `Copy UNATTENDED=yes QUEUE=none WHENEXISTS=replace`. The command result and every processed item are checked. **No** or closing the dialog acknowledges the displayed version while keeping the watcher active.
7. Events received while the confirmation dialog is open are gated by the task's `busy` state. After the dialog closes, the state is saved and the file is rechecked, with a bounded number of post-dialog rechecks.
8. Active task data is held in `Script.vars`, keyed by watcher ID. If an active task state update fails, the watcher and task registration are removed; the temporary folder is retained so an external editor is not deprived of its working file.
9. Removing a stale task cancels its watcher and removes its state, but does not immediately delete its temporary folder. Folders are left for age-based cleanup.
10. Orphan folders are eligible for cleanup only when they are direct children of the script's dedicated `%TEMP%` directory, match the generated `DAE_<timestamp>_<counter>[_attempt]` task-folder name, are not protected by an active task, and are at least 12 hours old. Reparse-point folders and folders whose age cannot be verified are left untouched. If active task state or a registered path is invalid, cleanup is skipped rather than guessing.
11. Initialization and shutdown cancel existing watchers and clear the in-memory task registrations. Temporary folders are left in place because an external editor may still have an open file handle. Cleanup runs during initialization and once per hour while Opus is running.


History

I recently switched to Directory Opus after using Total Commander for 20 years, and while many things in DOpus are much more advanced than in TC, a few details caused me serious inconvenience (batch file renaming is just trash, and configuring the mouse to work like in TC is simply impossible). But the biggest surprise for me was that DOpus allows you to seamlessly enter archives like folders and open files from there, yet changes made to these files are not saved. I was even more astonished when I found out that this issue is already 15 years old, and no one intends to do anything about it. I spent 3 hours with ChatGPT and created a script that fixes this problem. I have no plans to maintain or update it - it works great for me, and I hope it does for you too.


Design (for nerds)

The script deliberately separates the archive member from the file being edited. Directory Opus exposes archive contents through a virtual filesystem, while editors normally need a real filesystem file. The script therefore creates a private temporary working copy, opens it with the normal `FileType ACTION=open` handler, and watches that real file. The archive is modified only after explicit confirmation.

 1. Archive Member Detection
`OnDoubleClick()` ignores early double-click notifications and directories. `GetArchiveInfo()` walks upward from `item.realpath` until `FSUtil.GetType(path, "a")` identifies the nearest archive container. `IsPathUnder()` verifies that the candidate contains the original item path; the remaining suffix becomes the normalized inner member path. No archive format is hard-coded.

 2. Task Identity and Reuse
Each active member has a task stored in the `Script.vars` map and keyed by its watcher ID. The task fields are `file`, `folder`, `archive`, `inner`, `signature`, and `busy`. Physical archive paths are compared using Opus path comparison; normalized inner member paths are compared case-sensitively, so names such as `Readme.txt` and `readme.txt` remain distinct. `FindTask()` reuses the existing temporary file for the same archive/member pair. If that file has vanished, the watcher and task entry are removed; the folder is left for age-based cleanup.

 3. Temp Copy and Open
A new task gets a unique direct-child folder named `DAE_<timestamp>_<counter>[_attempt]` under `%TEMP%\DOpusArchiveEdit`. `NewTaskToken()` checks the base name and suffixes `_1` through `_100`, returning an empty token if all candidates are occupied. The archive member is copied there. The expected filename is checked first; `FindFileByName()` recursively handles extraction layouts that preserve subdirectories. The Read-Only attribute is cleared on a best-effort basis. `CreateTask()` records the initial signature, registers `FSUtil.WatchChanges()` for the single temporary file with `isw`, and saves the task under the returned watcher ID. The file is then opened through the normal file-type action. Setup failures cancel the watcher and remove the unhanded temporary copy.

 4. File Watching and Change Verification
The `isw` watcher reports changes to the individual file, including size and last-write-time changes. Its events are triggers, not proof that content changed. The quick signature is `size|last-write-time`; the full signature adds SHA-256. If the quick signature is unchanged, `ProcessChangedTask()` returns without hashing. After a quick-signature change, the script waits for a quiet period, calculates SHA-256, and checks the quick signature again to reject a file that changed during hashing. It then compares the new hash with the previously accepted hash: a match updates the metadata baseline without a confirmation dialog; a different hash proceeds to confirmation. Consequently, content changes that leave both size and last-write time unchanged are not independently detected by hashing or polling.

 5. Confirmation Dialogs
`ShowArchiveDialog()` and `ShowArchiveChangeDialog()` use the same `ShowArchiveSections()` renderer. They supply different section layouts and retain their own dialog resource names, while width, text wrapping, control placement, and height are calculated in one place. The dialogs are built as XML and displayed through the shared dialog runner.

 6. Confirmation and Write-Back
The change dialog shows the inner member and physical archive separately. Before writing after **Yes**, `ProcessChangedTask()` compares the current quick signature with the version shown in the dialog. If it changed, the script waits for a new stable signature and writes that newest stable version. `CopyItem()` runs `Copy UNATTENDED=yes QUEUE=none WHENEXISTS=replace`; it deliberately does not use `FORCE`, which can schedule replacement of an in-use destination for the next reboot. `CommandSucceeded()` requires a nonzero command result, the expected processed-item count, and no failed item. Only a successful write advances the accepted signature. A failed write keeps the old baseline.

 7. No / Close, Busy State, and Rechecks
Before showing the confirmation dialog, the task's `busy` flag is saved in `Script.vars`, so filesystem callbacks can see that this task is already being processed. **No** or closing the dialog acknowledges the stable version and keeps watching for later changes. A dialog error or failed write keeps the old baseline and suppresses an immediate retry of that exact version. After the dialog, `busy` is cleared and saved; `RecheckAfterDialog()` checks for a newer change. Post-dialog rechecks are bounded by `MAX_POST_DIALOG_RECHECKS`.

 8. Task State and Failure Handling
`TASK_FIELDS` is the shared field list used to serialize and restore task maps. `GetTasksMap()` is the access point for the task map. `SaveTaskOrFail()` makes one state-save attempt; if it fails, `RemoveTask()` cancels the watcher and erases the task registration. It does not retry the same save immediately, and it retains the temporary folder because an editor may still be using it. `Script.vars` is in-memory script state, not a durable task database: initialization and shutdown clear active task registrations and cancel their watchers.

 9. Cleanup and Lifecycle
Removing a task cancels its watcher and removes its `Script.vars` entry. `TaskFolderLexical()` is the sole owner of the normalized folder/name/file relationship and deliberately does not require the folder to exist; `TaskFolderForTask()` adds the existence and reparse-point checks needed before deletion. A working folder is deleted immediately only when setup fails before the file is handed to an external editor. Otherwise, folders remain under the dedicated `%TEMP%\DOpusArchiveEdit` root. Cleanup considers only direct child folders that match the script's generated `DAE_<timestamp>_<counter>[_attempt]` task-name pattern. Active task folders are protected; a registered folder that is already absent is validated lexically and then skipped, allowing cleanup of other orphan folders to continue. Invalid task state, an unsafe registered path, a conflicting file at the folder path, or an unsafe existing managed folder aborts cleanup rather than risking deletion. Eligible orphan folders are deleted only when their creation time is at least 12 hours old. Reparse-point folders and folders whose age cannot be verified are left untouched. Cleanup runs at initialization and once per hour. Shutdown cancels watchers and clears task registrations but leaves temporary folders because an external editor may still have an open file handle. The script cannot determine whether an editor still has such a handle after its task registration is gone.

Temporary working copies are not encrypted. The script does not detect whether an archive member was encrypted, so an extracted copy from a password-protected archive remains an acknowledged confidentiality risk until its temporary folder is removed.

The normal task lifecycle is:
`archive member` -> `task/temp copy` -> `watcher` -> `metadata change event` -> `settle/hash` -> `hash comparison` -> `confirmation (only if content changed)` -> `optional write-back` -> `new accepted baseline` -> `continue watching`.

---

*/

var FSO = new ActiveXObject("Scripting.FileSystemObject");
var TEMP_PATH = FSO.GetSpecialFolder(2).Path;
var TEMP_ROOT = TEMP_PATH + "\\DOpusArchiveEdit";
var TASKS_VAR = "DOpusArchiveEdit.Tasks";
var WATCH_PREFIX = "DOpusArchiveEdit.Task.";
var WRITE_SETTLE_MS = 600;
var MAX_SETTLE_ATTEMPTS = 3;
// Prevent an endless recheck loop when a file is repeatedly modified
// while confirmation dialogs are open.
var MAX_POST_DIALOG_RECHECKS = 2;
var ORPHAN_FOLDER_MAX_AGE_MS = 12 * 60 * 60 * 1000;
var TEMP_CLEANUP_TIMER_ID = 1;
var TEMP_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
var UNIQUE_COUNTER = 0;
var TASK_FOLDER_PREFIX = "DAE_";
var TASK_NAME_RE = new RegExp("^" + TASK_FOLDER_PREFIX + "\\d+_\\d+(?:_\\d+)?$");

// // ==================================================================
// Localization
// ==================================================================
function GetUserLanguage()
{
    try
    {
        // DOpus.language reports the active interface language using the
        // Directory Opus language-library name (e.g. "rus").
        var language = String(DOpus.language).toLowerCase();
        return /^(?:ru|rus|russian)$/.test(language) ? "ru" : "en";
    }
    catch (e)
    {
        return "en";
    }
}

var USER_LANG = GetUserLanguage();

var LANG = {
    en: {
        scriptDesc: "Extracts an archive member to a private temporary folder, watches it for changes, and copies the modified file back into the archive.",
        dialogTitle: "DOpusArchiveEdit",
        dialogTitleModified: "DOpusArchiveEdit - Archive file has been modified",
        actionLabel: "Write the new version back to the archive?",
        fileGroup: "File",
        archiveGroup: "Archive",
        buttonsYesNo: "Yes|No",
        buttonOK: "OK",
        msgFailedCreateTemp: "Failed to create the temporary folder:\n\n",
        msgFailedExtract: "Failed to extract the file from the archive:\n\n",
        msgArchiveLabel: "\n\nArchive:\n",
        msgFileCopiedNotFound: "The file was copied, but the temporary copy could not be found:\n\n",
        msgFailedMonitoring: "Failed to set up monitoring for the temporary file:\n\n",
        msgFailedOpen: "Failed to open the temporary file:\n\n",
        msgFailedStableVersion: "Failed to obtain a stable version of the file to write back to the archive.",
        msgArchiveUpdated: "Archive successfully updated:\n",
        msgFileLabel: "\n\u00A0\nFile:\n",
        msgFailedWriteBack: "Failed to write the file back to the archive:\n\n"
    },
    ru: {
        scriptDesc: "Извлекает файл из архива в приватную временную папку, отслеживает изменения и копирует изменённый файл обратно в архив.",
        dialogTitle: "DOpusArchiveEdit",
        dialogTitleModified: "DOpusArchiveEdit - Файл, открытый из архива, был изменён",
        actionLabel: "Записать новую версию обратно в архив?",
        fileGroup: "Файл",
        archiveGroup: "Архив",
        buttonsYesNo: "Да|Нет",
        buttonOK: "OK",
        msgFailedCreateTemp: "Не удалось создать временную папку:\n\n",
        msgFailedExtract: "Не удалось извлечь файл из архива:\n\n",
        msgArchiveLabel: "\n\nАрхив:\n",
        msgFileCopiedNotFound: "Файл был скопирован, но временная копия не найдена:\n\n",
        msgFailedMonitoring: "Не удалось установить наблюдение за временным файлом:\n\n",
        msgFailedOpen: "Не удалось открыть временный файл:\n\n",
        msgFailedStableVersion: "Не удалось получить стабильную версию файла для записи в архив.",
        msgArchiveUpdated: "Архив успешно обновлён:\n",
        msgFileLabel: "\n\u00A0\nФайл:\n",
        msgFailedWriteBack: "Не удалось записать файл обратно в архив:\n\n"
    }
};

function L(key)
{
    return LANG[USER_LANG][key] || LANG.en[key] || key;
}

// ==================================================================
// Logging
// ==================================================================
function Log(text)
{
    try { DOpus.Output(text); }
    catch (e) {}
}

// ==================================================================
// Dialog helpers
// ==================================================================
var DIALOG_MIN_WIDTH = 280;
var DIALOG_MAX_WIDTH = 520;
var DIALOG_MIN_HEIGHT = 74;
var DIALOG_SIDE_MARGIN = 12;
var DIALOG_BUTTON_GAP = 8;
var DIALOG_BUTTON_HEIGHT = 14;
var DIALOG_RESULT_ERROR = -1;

function XmlEscape(value)
{
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function DialogTextWithBreaks(value)
{
    return XmlEscape(String(value)).replace(/\r\n|\r|\n/g, "&#10;");
}

function LongestTextLine(value)
{
    var lines = String(value).split(/\r\n|\n|\r/);
    var longest = 0;
    for (var i = 0; i < lines.length; i++)
        if (lines[i].length > longest) longest = lines[i].length;
    return longest;
}

// The wrapper prefers readable path boundaries over arbitrary hard splits.
function FindLastWrapPosition(line, maxChars, minPosition, character)
{
    var limit = Math.min(maxChars - 1, line.length - 1);
    if (limit < 0) return -1;
    var pos = line.lastIndexOf(character, limit);
    return pos < minPosition ? -1 : pos;
}

function WrapDialogText(value, maxChars)
{
    var sourceLines = String(value).split(/\r\n|\n|\r/);
    var result = [];
    for (var i = 0; i < sourceLines.length; i++)
    {
        var line = sourceLines[i];
        if (!line.length) { result.push(""); continue; }
        while (line.length > maxChars)
        {
            var cut = -1;
            var minimumPathBreak = Math.floor(maxChars * 0.45);
            var backslashPos = FindLastWrapPosition(
                line, maxChars, minimumPathBreak, "\\"
            );
            var slashPos = FindLastWrapPosition(
                line, maxChars, minimumPathBreak, "/"
            );
            // Prefer path separators.
            if (backslashPos >= 0 || slashPos >= 0)
                cut = backslashPos > slashPos ? backslashPos + 1 : slashPos + 1;
            // Then try whitespace.
            if (cut < 0)
            {
                var minimumWordBreak = Math.floor(maxChars * 0.55);
                var spacePos = FindLastWrapPosition(
                    line, maxChars, minimumWordBreak, " "
                );
                var tabPos = FindLastWrapPosition(
                    line, maxChars, minimumWordBreak, "\t"
                );
                if (spacePos >= 0 || tabPos >= 0)
                    cut = spacePos > tabPos ? spacePos : tabPos;
            }
            // Finally try filename-friendly separators.
            if (cut < 0)
            {
                var minimumNameBreak = Math.floor(maxChars * 0.50);
                var underscorePos = FindLastWrapPosition(
                    line, maxChars, minimumNameBreak, "_"
                );
                var hyphenPos = FindLastWrapPosition(
                    line, maxChars, minimumNameBreak, "-"
                );
                if (underscorePos >= 0 || hyphenPos >= 0)
                    cut = underscorePos > hyphenPos ? underscorePos + 1 : hyphenPos + 1;
            }
            // No useful breakpoint: use a hard split.
            if (cut <= 0 || cut > maxChars) cut = maxChars;
            result.push(line.substr(0, cut));
            line = line.substr(cut);
            // Do not leave indentation whitespace at the start of the next line.
            while (
                line.length > 0 &&
                (line.charAt(0) == " " || line.charAt(0) == "\t")
            ) line = line.substr(1);
        }
        result.push(line);
    }
    return result.join("\n");
}

function DialogWidthForText(title, message)
{
    var messageWidth = 54 + Math.ceil(LongestTextLine(message) * 2.7);
    var titleWidth = 54 + Math.ceil(LongestTextLine(title) * 3.1);
    return Math.min(
        Math.max(messageWidth, titleWidth, DIALOG_MIN_WIDTH),
        DIALOG_MAX_WIDTH
    );
}

function DialogCharsForWidth(width)
{
    return Math.floor((width - 54) / 2.7);
}

function DialogStaticXml(name, text, x, y, width, height)
{
    return "<control halign=\"left\" height=\"" + height +
        "\" name=\"" + name + "\" title=\"" + DialogTextWithBreaks(text) +
        "\" type=\"static\" valign=\"top\" width=\"" + width +
        "\" x=\"" + x + "\" y=\"" + y + "\" />";
}

function DialogGroupXml(name, title, x, y, width, height)
{
    return "<control height=\"" + height + "\" name=\"" + name +
        "\" title=\"" + XmlEscape(title) + "\" type=\"group\" width=\"" +
        width + "\" x=\"" + x + "\" y=\"" + y + "\" />";
}

function BuildDialogXml(resourceName, title, width, height, contentXml, buttonsXml)
{
    return (
        "<resources><resource name=\"" + resourceName + "\" type=\"dialog\">" +
        "<dialog fontsize=\"10\" height=\"" + height +
        "\" lang=\"english\" title=\"" + XmlEscape(title) +
        "\" width=\"" + width + "\">" +
        contentXml + buttonsXml +
        "</dialog></resource></resources>"
    );
}

function ShowDialogXml(xml, window, icon)
{
    var dlg = DOpus.Dlg;
    if (window) dlg.window = window;
    dlg.template = xml;
    if (icon) dlg.icon = icon;
    return dlg.Show();
}

function BuildDialogButtons(buttonList, buttonWidth, buttonGap, buttonStartX, buttonY)
{
    var xml = "";
    for (var i = 0; i < buttonList.length; i++)
    {
        var closeCode = i + 1;
        var defaultAttr = i == 0 ? " default=\"yes\"" : "";
        xml +=
            "<control close=\"" + closeCode + "\"" +
            defaultAttr +
            " height=\"" + DIALOG_BUTTON_HEIGHT + "\"" +
            " name=\"button" + closeCode + "\"" +
            " title=\"" + XmlEscape(buttonList[i]) + "\"" +
            " type=\"button\" width=\"" + buttonWidth + "\"" +
            " x=\"" + (buttonStartX + i * (buttonWidth + buttonGap)) + "\"" +
            " y=\"" + buttonY + "\" />";
    }
    return xml;
}

function DialogButtonsForWidth(buttons, width, buttonY)
{
    var buttonList = String(buttons).split("|");
    var buttonWidth = 62;
    var totalButtonWidth =
        buttonList.length * buttonWidth +
        (buttonList.length - 1) * DIALOG_BUTTON_GAP;
    var buttonStartX = Math.max(
        Math.floor((width - totalButtonWidth) / 2),
        DIALOG_SIDE_MARGIN
    );
    return BuildDialogButtons(
        buttonList, buttonWidth, DIALOG_BUTTON_GAP,
        buttonStartX, buttonY
    );
}

var DIALOG_LINE_HEIGHT = 16;
var DIALOG_TOP_MARGIN = 8;
var DIALOG_SECTION_GAP = 6;
var DIALOG_BUTTON_MARGIN = 8;
var DIALOG_BOTTOM_MARGIN = 8;
var DIALOG_GROUP_TOP_PAD = 17;
var DIALOG_GROUP_BOTTOM_PAD = 7;
var DIALOG_GROUP_TEXT_PAD = 12;
var DIALOG_GROUP_SIDE_PAD = 8;

// Single owner of dialog geometry and XML layout.
// sections: [{ label: string|null, text: string }]
function ShowArchiveSections(sections, buttons, title, window, icon, resourceName)
{
    try
    {
        var plain = [];
        var i;
        for (i = 0; i < sections.length; i++)
            plain.push(String(sections[i].text));
        var width = DialogWidthForText(title, plain.join("\n"));
        var chars = DialogCharsForWidth(width);
        var contentWidth = width - DIALOG_SIDE_MARGIN * 2;
        var contentXml = "";
        var y = DIALOG_TOP_MARGIN;
        for (i = 0; i < sections.length; i++)
        {
            var section = sections[i];
            var text = WrapDialogText(section.text, chars);
            var textHeight = Math.max(
                DIALOG_LINE_HEIGHT,
                text.split("\n").length * DIALOG_LINE_HEIGHT
            );
            if (section.label)
            {
                var groupHeight =
                    DIALOG_GROUP_TOP_PAD + textHeight + DIALOG_GROUP_BOTTOM_PAD;
                contentXml += DialogGroupXml(
                    "group" + i, section.label,
                    DIALOG_SIDE_MARGIN, y, contentWidth, groupHeight
                );
                contentXml += DialogStaticXml(
                    "text" + i, text,
                    DIALOG_SIDE_MARGIN + DIALOG_GROUP_SIDE_PAD,
                    y + DIALOG_GROUP_TEXT_PAD,
                    contentWidth - DIALOG_GROUP_SIDE_PAD * 2,
                    textHeight
                );
                y += groupHeight + DIALOG_SECTION_GAP;
            }
            else
            {
                contentXml += DialogStaticXml(
                    "text" + i, text,
                    DIALOG_SIDE_MARGIN, y, contentWidth, textHeight
                );
                y += textHeight + DIALOG_SECTION_GAP;
            }
        }
        var buttonY = y - DIALOG_SECTION_GAP + DIALOG_BUTTON_MARGIN;
        var height = Math.max(
            buttonY + DIALOG_BUTTON_HEIGHT + DIALOG_BOTTOM_MARGIN,
            DIALOG_MIN_HEIGHT
        );
        return ShowDialogXml(
            BuildDialogXml(
                resourceName, title, width, height,
                contentXml, DialogButtonsForWidth(buttons, width, buttonY)
            ),
            window, icon
        );
    }
    catch (e)
    {
        Log("ShowArchiveSections ERROR: " + e);
        return DIALOG_RESULT_ERROR;
    }
}

function ShowArchiveDialog(message, buttons, title, window, icon)
{
    return ShowArchiveSections(
        [{ label: null, text: String(message) }],
        buttons, title, window, icon, "archiveEditDialog"
    );
}

function ShowArchiveChangeDialog(inner, archive, buttons, title, window, icon)
{
    return ShowArchiveSections(
        [
            { label: L("fileGroup"), text: String(inner) },
            { label: null, text: L("actionLabel") },
            { label: L("archiveGroup"), text: String(archive) }
        ],
        buttons, title, window, icon, "archiveEditChangeDialog"
    );
}

// ==================================================================
// Script state
// ==================================================================
function ResolveStateVars(vars)
{
    if (vars) return vars;
    // Script.vars is unavailable during OnInit; regular events use Script.vars.
    // OnInit receives an explicit ScriptInitData.vars object instead.
    try { return Script.vars; }
    catch (e) { return null; }
}

function GetTasksMap(vars)
{
    try
    {
        var stateVars = ResolveStateVars(vars);
        if (!stateVars) return null;
        if (!stateVars.Exists(TASKS_VAR))
            stateVars.Set(TASKS_VAR, DOpus.Create.Map());
        return stateVars.Get(TASKS_VAR);
    }
    catch (e)
    {
        Log("GetTasksMap ERROR: " + e);
        return null;
    }
}

function CancelWatcher(watchId)
{
    try
    {
        DOpus.FSUtil.CancelWatchChanges(String(watchId));
        return true;
    }
    catch (e)
    {
        Log("CANCEL WATCHER ERROR: " + watchId + " -> " + e);
        return false;
    }
}

var TASK_FIELDS = ["file", "folder", "archive", "inner", "signature", "busy"];

function SaveTask(task, vars)
{
    try
    {
        var tasks = GetTasksMap(vars);
        if (!tasks) return false;
        var data = DOpus.Create.Map();
        for (var i = 0; i < TASK_FIELDS.length; i++)
        {
            var name = TASK_FIELDS[i];
            data.Set(name, task[name]);
        }
        tasks.Set(task.watchId, data);
        return true;
    }
    catch (e)
    {
        Log("SaveTask ERROR: " + e);
        return false;
    }
}

function SaveTaskOrFail(task, context, vars)
{
    if (SaveTask(task, vars)) return true;
    Log("STATE UPDATE FAILED; REMOVING TASK (" + context + "): " + task.watchId);
    RemoveTask(task, vars);
    return false;
}

function LoadTask(watchId, vars)
{
    try
    {
        var tasks = GetTasksMap(vars);
        if (!tasks) return null;
        var id = String(watchId);
        if (!tasks.Exists(id)) return null;
        var data = tasks.Get(id);
        if (!data) return null;
        if (data.Get("file") == null || data.Get("folder") == null) return null;
        var task = { watchId: id };
        for (var i = 0; i < TASK_FIELDS.length; i++)
        {
            var name = TASK_FIELDS[i];
            var value = data.Get(name);
            task[name] = name == "busy" ? !!value : String(value);
        }
        if (!task.file || !task.folder) return null;
        return task;
    }
    catch (e)
    {
        Log("LoadTask ERROR: " + e);
        return null;
    }
}

function IsReparseFolder(path)
{
    try
    {
        var folder = FSO.GetFolder(path);
        return (Number(folder.Attributes) & 1024) != 0;
    }
    catch (e)
    {
        return true;
    }
}

// Lexical rule shared by active-task protection and orphan-folder cleanup.
function IsTaskFolderPath(path)
{
    try
    {
        var normalized = NormalizePath(path);
        if (!normalized) return false;
        if (!EqualPath(ParentFolder(normalized), TEMP_ROOT)) return false;
        return TASK_NAME_RE.test(normalized.substr(normalized.lastIndexOf("\\") + 1));
    }
    catch (e)
    {
        return false;
    }
}

// A managed task folder must also exist and must not be a reparse point.
function IsManagedTaskFolder(path)
{
    if (!path || !FolderExists(path)) return false;
    var normalized = NormalizePath(path);
    if (!normalized || !IsTaskFolderPath(normalized)) return false;
    return !IsReparseFolder(normalized);
}

// The sole owner of the lexical folder/file relationship for a task.
// This intentionally does not require the folder to exist, because cleanup
// must still validate a registered path after its folder has disappeared.
function TaskFolderLexical(task)
{
    if (!task) return "";
    var folder = NormalizePath(task.folder);
    if (!folder || !IsTaskFolderPath(folder)) return "";
    if (!task.file || !IsPathUnder(folder, task.file)) return "";
    return folder;
}

// A task folder must also exist and must not be a reparse point.
function TaskFolderForTask(task)
{
    var folder = TaskFolderLexical(task);
    if (!folder || !IsManagedTaskFolder(folder)) return "";
    return folder;
}

function DeleteTaskFolder(folder)
{
    if (!IsManagedTaskFolder(folder))
    {
        Log("TEMP FOLDER NOT REMOVED (not a managed task folder): " + folder);
        return false;
    }
    try
    {
        FSO.DeleteFolder(folder, true);
        var removed = !FolderExists(folder);
        if (removed)
            Log("TEMP FOLDER REMOVED: " + folder);
        else
            Log("TEMP FOLDER DELETE INCOMPLETE: " + folder);
        return removed;
    }
    catch (e)
    {
        Log("TEMP FOLDER DELETE ERROR: " + folder + " -> " + e);
        return false;
    }
}

// deleteFolder is true only when failure occurred before handing the file to an editor.
function RemoveTask(task, vars, deleteFolder)
{
    if (!task) return;
    CancelWatcher(task.watchId);
    try
    {
        var tasks = GetTasksMap(vars);
        if (tasks) tasks.Erase(task.watchId);
    }
    catch (e2)
    {
        Log("RemoveTask state ERROR: " + e2);
    }
    if (deleteFolder)
    {
        var taskFolder = TaskFolderForTask(task);
        if (taskFolder) DeleteTaskFolder(taskFolder);
    }
    Log("TASK REMOVED: " + task.file);
}

function GetTaskFolders(vars)
{
    var folders = [];
    try
    {
        var tasks = GetTasksMap(vars);
        if (!tasks) return null;

        var root = FSO.GetFolder(TEMP_ROOT);
        var existingFolders = [];
        var existingFiles = [];
        var rootFolders = new Enumerator(root.SubFolders);
        while (!rootFolders.atEnd())
        {
            var existingFolder = NormalizePath(String(rootFolders.item().Path));
            if (!existingFolder) return null;
            existingFolders.push(existingFolder);
            rootFolders.moveNext();
        }
        var rootFiles = new Enumerator(root.Files);
        while (!rootFiles.atEnd())
        {
            var existingFile = NormalizePath(String(rootFiles.item().Path));
            if (!existingFile) return null;
            existingFiles.push(existingFile);
            rootFiles.moveNext();
        }

        var e = new Enumerator(tasks);
        while (!e.atEnd())
        {
            var task = LoadTask(String(e.item()), vars);
            if (!task) return null;

            // Validate the registered path even when its folder has vanished.
            // This permits a genuinely missing task folder without trusting
            // malformed state or a path outside this script's private root.
            var folder = TaskFolderLexical(task);
            if (!folder) return null;

            // A file occupying the registered folder path is not a missing
            // folder; it is an inconsistent filesystem state, so abort cleanup.
            for (var f = 0; f < existingFiles.length; f++)
                if (EqualPath(existingFiles[f], folder)) return null;

            var found = false;
            for (var d = 0; d < existingFolders.length; d++)
            {
                if (EqualPath(existingFolders[d], folder))
                {
                    found = true;
                    break;
                }
            }

            if (!found)
            {
                Log("ACTIVE TASK FOLDER ALREADY ABSENT: " + folder);
                e.moveNext();
                continue;
            }

            // Existing folders must still pass the full managed-folder and
            // reparse-point checks before they are protected.
            if (!IsManagedTaskFolder(folder)) return null;
            folders.push(folder);
            e.moveNext();
        }
    }
    catch (e)
    {
        Log("GetTaskFolders ERROR: " + e);
        return null;
    }
    return folders;
}

function IsProtectedFolder(path, protectedFolders)
{
    if (!protectedFolders) return false;
    for (var i = 0; i < protectedFolders.length; i++)
        if (EqualPath(path, protectedFolders[i])) return true;
    return false;
}

function CleanupOrphanTempFolders(vars)
{
    try
    {
        if (!FolderExists(TEMP_ROOT)) return;
        if (IsReparseFolder(TEMP_ROOT))
        {
            Log("TEMP ROOT CLEANUP SKIPPED (root is a reparse point): " + TEMP_ROOT);
            return;
        }
        var protectedFolders = GetTaskFolders(vars);
        if (!protectedFolders)
        {
            Log("TEMP CLEANUP SKIPPED (active task state is unavailable)");
            return;
        }
        var root = FSO.GetFolder(TEMP_ROOT);
        var folders = new Enumerator(root.SubFolders);
        var now = new Date().getTime();
        var removed = 0;
        while (!folders.atEnd())
        {
            var folder = folders.item();
            folders.moveNext();
            var folderPath = NormalizePath(String(folder.Path));
            // Never traverse or delete folders that do not match our exact task-folder rules.
            if (!IsManagedTaskFolder(folderPath)) continue;
            if (IsProtectedFolder(folderPath, protectedFolders)) continue;
            var created = new Date(folder.DateCreated).getTime();
            if (!created || isNaN(created)) continue;
            if (now - created < ORPHAN_FOLDER_MAX_AGE_MS) continue;
            if (DeleteTaskFolder(folderPath)) removed++;
        }
        if (removed > 0)
            Log("ORPHAN TEMP FOLDERS REMOVED = " + removed);
    }
    catch (e)
    {
        Log("CleanupOrphanTempFolders ERROR: " + e);
    }
}

function CleanupTasks(vars)
{
    try
    {
        var tasks = GetTasksMap(vars);
        if (!tasks) return;
        var ids = [];
        var e = new Enumerator(tasks);
        while (!e.atEnd())
        {
            ids.push(String(e.item()));
            e.moveNext();
        }
        for (var i = 0; i < ids.length; i++)
            CancelWatcher(ids[i]);
        tasks.Clear();
    }
    catch (e2)
    {
        Log("CleanupTasks ERROR: " + e2);
    }
}

function FindTask(archive, inner)
{
    try
    {
        var tasks = GetTasksMap();
        if (!tasks) return null;
        var e = new Enumerator(tasks);
        while (!e.atEnd())
        {
            var id = String(e.item());
            var task = LoadTask(id);
            e.moveNext();
            if (!task) continue;
            if (EqualPath(task.archive, archive) && EqualInnerPath(task.inner, inner))
                return task;
        }
    }
    catch (e)
    {
        Log("FindTask ERROR: " + e);
    }
    return null;
}

// ==================================================================
// Basic utilities
// ==================================================================
function Lower(value)
{
    return String(value).toLowerCase();
}

function NormalizePath(value)
{
    if (!value) return "";
    try
    {
        // Use Opus normalization so UNC roots and virtual paths keep valid roots.
        var path = DOpus.FSUtil.NewPath(String(value));
        return path == null ? "" : String(path);
    }
    catch (e)
    {
        Log("NormalizePath ERROR: " + value + " -> " + e);
        return "";
    }
}

function NormalizeInnerPath(value)
{
    if (!value) return "";
    return String(value)
        .replace(/[\\\/]+/g, "\\")
        .replace(/^\\+/, "")
        .replace(/\\+$/, "");
}

function EqualPath(a, b)
{
    if (!a || !b) return false;
    return DOpus.FSUtil.ComparePath(String(a), String(b));
}

function EqualInnerPath(a, b)
{
    if (!a || !b) return false;
    // Archive member names are case-sensitive; normalize separators only.
    return NormalizeInnerPath(a) == NormalizeInnerPath(b);
}

function IsPathUnder(root, path)
{
    if (!root || !path) return false;
    try
    {
        // With the p flag, path1 is tested against path2 as its parent.
        return DOpus.FSUtil.ComparePath(String(path), String(root), "p");
    }
    catch (e)
    {
        Log("IsPathUnder ERROR: " + root + " -> " + path + " -> " + e);
        return false;
    }
}

function FileExists(path)
{
    try { return FSO.FileExists(path); }
    catch (e) { return false; }
}

function FolderExists(path)
{
    try { return FSO.FolderExists(path); }
    catch (e) { return false; }
}

function ParentFolder(path)
{
    try { return NormalizePath(FSO.GetParentFolderName(path)); }
    catch (e) { return ""; }
}

function EnsureFolder(path)
{
    if (!path) return false;
    if (FolderExists(path)) return true;
    var parent = ParentFolder(path);
    if (parent && !FolderExists(parent) && !EnsureFolder(parent)) return false;
    try
    {
        FSO.CreateFolder(path);
        return FolderExists(path);
    }
    catch (e)
    {
        return FolderExists(path);
    }
}

function EnsureTempRoot()
{
    if (!EnsureFolder(TEMP_ROOT)) return false;
    if (IsReparseFolder(TEMP_ROOT))
    {
        Log("TEMP ROOT IS A REPARSE POINT; REFUSING TO USE IT: " + TEMP_ROOT);
        return false;
    }
    return true;
}

function GetFileState(path)
{
    try
    {
        if (!FileExists(path)) return null;
        var file = FSO.GetFile(path);
        var modified = new Date(file.DateLastModified).getTime();
        var size = String(file.Size);
        return {
            size: size,
            modified: String(modified),
            quick: size + "|" + String(modified)
        };
    }
    catch (e)
    {
        Log("GetFileState ERROR: " + e);
        return null;
    }
}

function FileQuickSignature(path)
{
    var state = GetFileState(path);
    return state ? state.quick : "";
}

function SignatureQuickPart(signature)
{
    if (!signature) return "";
    var text = String(signature);
    var first = text.indexOf("|");
    if (first < 0) return text;
    var second = text.indexOf("|", first + 1);
    return second < 0 ? text : text.substr(0, second);
}

function SignatureHashPart(signature)
{
    if (!signature) return "";
    var text = String(signature);
    var pos = text.lastIndexOf("|");
    return pos < 0 ? "" : text.substr(pos + 1);
}

function FileSignature(path, cachedSignature)
{
    try
    {
        var state = GetFileState(path);
        if (!state) return "";
        // WatchChanges monitors size and last-write time, so an unchanged quick
        // signature lets us reuse the existing SHA-256 result. This means the
        // hash is a verifier after a metadata-triggered event, not an independent
        // polling mechanism for content-only changes.
        if (
            cachedSignature &&
            SignatureQuickPart(cachedSignature) == state.quick
        ) return String(cachedSignature);
        var hash = DOpus.FSUtil.Hash(path, "sha256");
        return state.quick + "|" + String(hash);
    }
    catch (e)
    {
        Log("FileSignature ERROR: " + e);
        return "";
    }
}

// ==================================================================
// Archive handling
// ==================================================================
function IsArchive(path)
{
    try { return DOpus.FSUtil.GetType(path, "a") == "file"; }
    catch (e) { return false; }
}

function GetArchiveInfo(item)
{
    try
    {
        if (!item || item.is_dir) return null;
        var full = NormalizePath(String(item.realpath));
        var p = DOpus.FSUtil.NewPath(full);
        // Walk virtual path components upward until Opus identifies an archive.
        while (p.test_parent)
        {
            p.Parent();
            var candidate = NormalizePath(String(p));
            if (!IsArchive(candidate)) continue;
            if (!IsPathUnder(candidate, full)) continue;
            var inner = NormalizeInnerPath(full.substr(candidate.length));
            if (!inner) return null;
            Log("realpath = " + full);
            Log("archive = " + candidate);
            Log("inner   = " + inner);
            return { archive: candidate, inner: inner };
        }
    }
    catch (e)
    {
        Log("GetArchiveInfo ERROR: " + e);
    }
    return null;
}

function SplitInnerPath(inner)
{
    inner = NormalizeInnerPath(inner);
    var pos = inner.lastIndexOf("\\");
    if (pos < 0) return { dir: "", name: inner };
    return {
        dir: inner.substr(0, pos),
        name: inner.substr(pos + 1)
    };
}

// An archive path can be used as a normal Copy destination; Directory Opus
// treats archives as folder-like containers for Copy operations.
function ArchiveDestination(task)
{
    var archive = NormalizePath(task.archive);
    if (!archive) return "";
    var parts = SplitInnerPath(task.inner);
    if (!parts.dir) return archive;
    return archive.replace(/[\\]+$/, "") + "\\" + parts.dir;
}

// ==================================================================
// DOpus copy / open operations
// ==================================================================
// Command.RunCommand() returning non-zero only means that the command ran for
// at least some files. Check every processed Item as well so a partial failure
// cannot be mistaken for a successful archive update or file open.
function CommandSucceeded(cmd, result)
{
    if (result == 0) return false;
    try
    {
        var expectedCount = Number(cmd.filecount);
        if (!expectedCount) return false;
        var files = cmd.files;
        var e = new Enumerator(files);
        var checkedCount = 0;
        while (!e.atEnd())
        {
            var item = e.item();
            checkedCount++;
            if (item.failed)
            {
                try { Log("COMMAND ITEM FAILED: " + String(item)); }
                catch (e1) {}
                return false;
            }
            e.moveNext();
        }
        if (checkedCount != expectedCount)
        {
            Log("COMMAND ITEM COUNT MISMATCH: expected=" + expectedCount + " checked=" + checkedCount);
            return false;
        }
        return true;
    }
    catch (e2)
    {
        Log("CommandSucceeded ERROR: " + e2);
        return false;
    }
}

function CopyItem(source, destination)
{
    try
    {
        if (!destination)
        {
            Log("COPY NOT STARTED: destination path is empty");
            return false;
        }
        var cmd = DOpus.Create.Command();
        cmd.AddFile(source);
        cmd.SetDest(destination);
        Log("COPY: " + String(source) + " -> " + String(destination));
        // Do not use FORCE: Opus may schedule an in-use destination for replacement
        // at the next reboot while reporting the copy command as successful.
        // WHENEXISTS handles ordinary member-name collisions; UNATTENDED suppresses
        // prompts, and QUEUE=none prevents treating a queued copy as completed.
        var result = cmd.RunCommand("Copy UNATTENDED=yes QUEUE=none WHENEXISTS=replace");
        var success = CommandSucceeded(cmd, result);
        Log("COPY RESULT = " + result + ", SUCCESS = " + success);
        return success;
    }
    catch (e)
    {
        Log("CopyItem ERROR: " + e);
        return false;
    }
}

function OpenWithDefaultHandler(path)
{
    try
    {
        var cmd = DOpus.Create.Command();
        cmd.AddFile(path);
        Log("OPEN: " + path);
        var result = cmd.RunCommand("FileType ACTION=open");
        var success = CommandSucceeded(cmd, result);
        Log("OPEN RESULT = " + result + ", SUCCESS = " + success);
        return success;
    }
    catch (e)
    {
        Log("OpenWithDefaultHandler ERROR: " + e);
        return false;
    }
}

// Fallback for archive handlers that extract into subdirectories. Search is by
// basename because only one archive member was requested.
function FindFileByName(folderPath, wantedName)
{
    try
    {
        var folder = FSO.GetFolder(folderPath);
        var files = new Enumerator(folder.Files);
        while (!files.atEnd())
        {
            var file = files.item();
            files.moveNext();
            if (Lower(file.Name) == Lower(wantedName))
                return NormalizePath(String(file.Path));
        }
        var folders = new Enumerator(folder.SubFolders);
        while (!folders.atEnd())
        {
            var sub = folders.item();
            folders.moveNext();
            var found = FindFileByName(String(sub.Path), wantedName);
            if (found) return found;
        }
    }
    catch (e)
    {
        Log("FindFileByName ERROR: " + e);
    }
    return null;
}

// ==================================================================
// Task creation and unique identifiers
// ==================================================================
function NextUniqueNumber()
{
    UNIQUE_COUNTER++;
    return UNIQUE_COUNTER;
}

function NewTaskToken()
{
    var base =
        TASK_FOLDER_PREFIX +
        String(new Date().getTime()) +
        "_" +
        String(NextUniqueNumber());
    // Check the base name and each numbered suffix exactly once.
    for (var attempt = 0; attempt <= 100; attempt++)
    {
        var candidate = attempt == 0 ? base : base + "_" + String(attempt);
        var path = NormalizePath(TEMP_ROOT + "\\" + candidate);
        if (!FolderExists(path) && !FileExists(path)) return candidate;
    }
    return "";
}

function CreateTask(archive, inner, tempFile, tempFolder, taskToken)
{
    try
    {
        var tasks = GetTasksMap();
        if (!tasks) return null;
        // watchId serves two purposes:
        // 1. the ID returned by OnFilesystemChange;
        // 2. the key of this task in Script.vars.
        // The task is saved immediately after the watcher is created.
        var normalizedFile = NormalizePath(tempFile);
        var normalizedFolder = NormalizePath(tempFolder);
        var normalizedArchive = NormalizePath(archive);
        var normalizedInner = NormalizeInnerPath(inner);
        if (!normalizedFile || !normalizedFolder || !normalizedArchive || !normalizedInner)
        {
            Log("TASK NOT CREATED: path normalization failed");
            return null;
        }
        var task = {
            watchId: WATCH_PREFIX + String(taskToken),
            file: normalizedFile,
            folder: normalizedFolder,
            archive: normalizedArchive,
            inner: normalizedInner,
            signature: FileSignature(normalizedFile),
            busy: false
        };
        // i = single file, s = size, w = last-write time.
        var result = DOpus.FSUtil.WatchChanges(
            task.watchId,
            task.file,
            "isw"
        );
        Log(
            "FILE WATCHER CREATED: " +
            task.file +
            " (code: " + result + ")"
        );
        if (result != 0)
        {
            Log("WATCHER CREATION FAILED: " + result);
            return null;
        }
        if (!SaveTask(task))
        {
            CancelWatcher(task.watchId);
            return null;
        }
        Log("TASK REGISTERED");
        Log("WATCH ID    = " + task.watchId);
        Log("TEMP FILE   = " + task.file);
        Log("TEMP FOLDER = " + task.folder);
        Log("ARCH        = " + task.archive);
        Log("INNER       = " + task.inner);
        Log("SIG         = " + (task.signature ? task.signature : "<empty>"));
        return task;
    }
    catch (e)
    {
        Log("CreateTask ERROR: " + e);
        return null;
    }
}

// ==================================================================
// Archive double-click handling
// ==================================================================
function HandleArchiveDoubleClick(data, info)
{
    var taskFolder = "";

    function Fail(message, cleanupFolder)
    {
        if (cleanupFolder && taskFolder && FolderExists(taskFolder))
            DeleteTaskFolder(taskFolder);
        ShowArchiveDialog(
            message,
            L("buttonOK"),
            L("dialogTitle"),
            data.tab,
            "error"
        );
        return true;
    }

    if (!EnsureTempRoot())
        return Fail(L("msgFailedCreateTemp") + TEMP_ROOT, false);

    var taskToken = NewTaskToken();
    if (!taskToken)
        return Fail(L("msgFailedCreateTemp") + TEMP_ROOT, false);

    taskFolder = NormalizePath(TEMP_ROOT + "\\" + taskToken);
    if (!taskFolder || !EnsureFolder(taskFolder))
        return Fail(L("msgFailedCreateTemp") + taskFolder, true);

    var expectedFile = taskFolder + "\\" + String(data.item.name);
    if (!CopyItem(data.item, taskFolder))
    {
        return Fail(
            L("msgFailedExtract") +
            info.inner +
            L("msgArchiveLabel") +
            info.archive,
            true
        );
    }

    var tempFile = expectedFile;
    if (!FileExists(tempFile))
    {
        // Some archive handlers preserve extraction subdirectories.
        var copied = FindFileByName(taskFolder, String(data.item.name));
        if (copied) tempFile = copied;
    }
    if (!FileExists(tempFile))
        return Fail(L("msgFileCopiedNotFound") + expectedFile, true);

    try
    {
        var copiedFile = FSO.GetFile(tempFile);
        copiedFile.Attributes = copiedFile.Attributes & ~1;
    }
    catch (eAttr)
    {
        Log("Could not clear read-only attribute: " + eAttr);
    }

    var task = CreateTask(
        info.archive,
        info.inner,
        tempFile,
        taskFolder,
        taskToken
    );
    if (!task)
        return Fail(L("msgFailedMonitoring") + tempFile, true);

    if (!OpenWithDefaultHandler(task.file))
    {
        RemoveTask(task, null, true);
        return Fail(L("msgFailedOpen") + task.file, false);
    }
    return true;
}

// ==================================================================
// Change processing
// ==================================================================
function WaitForStableFileSignature(path, startingQuick)
{
    var observedQuick = startingQuick;
    for (var attempt = 0; attempt < MAX_SETTLE_ATTEMPTS; attempt++)
    {
        // Editors may emit multiple events during a save. Wait for a quiet period.
        DOpus.Delay(WRITE_SETTLE_MS);
        var nextQuick = FileQuickSignature(path);
        if (!nextQuick) return "";
        if (nextQuick != observedQuick)
        {
            observedQuick = nextQuick;
            continue;
        }
        // Calculate the expensive hash only after the cheap metadata is stable.
        var stableSignature = FileSignature(path);
        if (!stableSignature) return "";
        // Verify that the file did not change while the hash was calculated.
        var verifyQuick = FileQuickSignature(path);
        if (verifyQuick == observedQuick) return stableSignature;
        observedQuick = verifyQuick;
    }
    return "";
}

function RecheckAfterDialog(task, depth, ignoredSignature)
{
    if (!task || task.busy || !FileExists(task.file)) return;
    var latest = FileSignature(task.file, task.signature);
    if (!latest || latest == task.signature) return;
    // Do not immediately retry the exact version that just failed; still catch
    // a newer version that appeared while either dialog was open.
    if (ignoredSignature && latest == ignoredSignature) return;
    ProcessChangedTask(task, depth);
}

function ProcessChangedTask(task, depth)
{
    if (!task) return;
    if (depth == undefined) depth = 0;
    if (task.busy)
    {
        Log("WATCH EVENT WHILE BUSY: " + task.file);
        return;
    }
    if (!FileExists(task.file))
    {
        Log("WATCH EVENT but target file is absent: " + task.file);
        return;
    }
    var currentQuick = FileQuickSignature(task.file);
    if (!currentQuick) return;
    if (
        task.signature &&
        currentQuick == SignatureQuickPart(task.signature)
    )
    {
        Log("WATCH EVENT, quick signature unchanged: " + task.file);
        return;
    }
    Log("POSSIBLE CHANGE detected: " + task.file);
    var stableSignature = WaitForStableFileSignature(
        task.file,
        currentQuick
    );
    if (!stableSignature)
    {
        // Keep the old baseline so an unfinished save is not marked as processed.
        Log(
            "FILE STILL CHANGING OR COULD NOT BE VERIFIED; waiting for another event: " +
            task.file
        );
        return;
    }
    // Metadata can change even when the file content does not. SHA-256 owns
    // this decision: acknowledge the new metadata without asking to write an
    // identical file back into the archive.
    if (
        task.signature &&
        SignatureHashPart(stableSignature) == SignatureHashPart(task.signature)
    )
    {
        task.signature = stableSignature;
        Log("WATCH EVENT, content unchanged (hash match): " + task.file);
        SaveTaskOrFail(task, "METADATA-ONLY BASELINE");
        return;
    }
    var oldSignature = task.signature;
    // Store the busy state before showing the modal dialog. Filesystem events
    // may still arrive while the dialog is open, and they must not start a
    // second confirmation flow for the same task.
    task.busy = true;
    if (!SaveTaskOrFail(task, "BUSY STATE UPDATE")) return;
    Log("==================================================");
    Log("CHANGE CONFIRMED: " + task.file);
    Log("OLD SIG = " + oldSignature);
    Log("NEW SIG = " + stableSignature);
    Log("==================================================");
    var answer = ShowArchiveChangeDialog(
        task.inner,
        task.archive,
        L("buttonsYesNo"),
        L("dialogTitleModified")
    );
    // Keep the dialog error state separate from a real "No"/Close decision.
    Log("DIALOG RESULT = " + answer);
    var recheckIgnoreSignature = "";
    if (answer == DIALOG_RESULT_ERROR)
    {
        // A UI failure is not a user rejection. Keep the old baseline. Skip
        // this exact version on the immediate recheck, but detect a newer edit.
        task.signature = oldSignature;
        recheckIgnoreSignature = stableSignature;
        Log("DIALOG ERROR -> keep old baseline and continue watching");
    }
    else if (answer == 1)
    {
        // Reconfirm the source before writing. If it changed while the dialog
        // was open, save the newest stable version rather than an older snapshot.
        var writeQuick = FileQuickSignature(task.file);
        var decisionQuick = SignatureQuickPart(stableSignature);
        var writeSignature = stableSignature;
        if (writeQuick != decisionQuick)
            writeSignature = WaitForStableFileSignature(task.file, writeQuick);
        if (!writeSignature)
        {
            task.signature = oldSignature;
            recheckIgnoreSignature = stableSignature;
            ShowArchiveDialog(
                L("msgFailedStableVersion"),
                L("buttonOK"),
                L("dialogTitle")
            );
        }
        else
        {
            var destination = ArchiveDestination(task);
            var success = CopyItem(task.file, destination);
            if (success)
            {
                // The copied version becomes the new baseline. A later edit is
                // detected by the post-dialog recheck or the watcher event.
                task.signature = writeSignature;
                ShowArchiveDialog(
                    L("msgArchiveUpdated") +
                    task.archive +
                    L("msgFileLabel") +
                    task.inner,
                    L("buttonOK"),
                    L("dialogTitle")
                );
            }
            else
            {
                // The archive still contains the previous version, so do not
                // silently advance the baseline after a failed write-back.
                task.signature = oldSignature;
                recheckIgnoreSignature = writeSignature;
                ShowArchiveDialog(
                    L("msgFailedWriteBack") +
                    task.inner +
                    L("msgArchiveLabel") +
                    task.archive,
                    L("buttonOK"),
                    L("dialogTitle")
                );
            }
        }
    }
    else
    {
        // "No" means: acknowledge this exact stable version, but keep watching
        // for a later modification. Closing the dialog without choosing Yes is
        // treated the same way.
        task.signature = stableSignature;
        Log("USER: No/Close -> keep watching (dialog result=" + answer + ")");
    }
    task.busy = false;
    // Store the cleared busy state. If the update fails, remove the watcher
    // registration but retain its folder for age-based cleanup because an
    // editor may still have the file open.
    if (!SaveTaskOrFail(task, "FINAL BUSY CLEAR")) return;
    if (depth < MAX_POST_DIALOG_RECHECKS)
        RecheckAfterDialog(task, depth + 1, recheckIgnoreSignature);
}

// ==================================================================
// Events
// ==================================================================
function OnFilesystemChange(data)
{
    try
    {
        var id = String(data.id);
        Log("FS CHANGE id=" + id);
        var task = LoadTask(id);
        if (!task)
        {
            Log("NO TASK FOR WATCH ID: " + id);
            return;
        }
        Log("WATCH EVENT FOR TASK: " + task.file);
        ProcessChangedTask(task);
    }
    catch (e)
    {
        Log("OnFilesystemChange ERROR: " + e);
    }
}

function OnDoubleClick(data)
{
    try
    {
        if (data.early || data.is_dir) return false;
        var info = GetArchiveInfo(data.item);
        if (!info) return false;
        var existingTask = FindTask(info.archive, info.inner);
        if (existingTask)
        {
            if (FileExists(existingTask.file))
            {
                Log(
                    "TASK ALREADY EXISTS, OPEN EXISTING TEMP: " +
                    info.archive + " -> " + info.inner
                );
                if (!OpenWithDefaultHandler(existingTask.file))
                    Log("OPEN EXISTING TEMP FAILED: " + existingTask.file);
                return true;
            }
            Log("STALE TASK, REMOVING: " + existingTask.file);
            RemoveTask(existingTask);
        }
        Log(
            "ARCHIVE FILE DOUBLE-CLICK: " +
            info.archive + " -> " + info.inner
        );
        return HandleArchiveDoubleClick(data, info);
    }
    catch (e)
    {
        Log("OnDoubleClick ERROR: " + e);
        return false;
    }
}

function OnInit(initData)
{
    initData.log_prefix = "DOpusArchiveEdit";
    initData.name = "DOpus Archive Edit Watcher";
    initData.min_version = "13.0";
    initData.desc = L("scriptDesc");
    initData.copyright = "CYTEKU";
    initData.default_enable = true;
    initData.early_dblclk = false;
    // Existing watchers are cancelled. Their folders are left in TEMP_ROOT;
    // only script-named folders at least 12 hours old are eligible for cleanup.
    CleanupTasks(initData.vars);
    if (EnsureTempRoot())
        CleanupOrphanTempFolders(initData.vars);
    else
        Log("TEMP ROOT COULD NOT BE CREATED OR IS UNSAFE: " + TEMP_ROOT);
    try
    {
        if (!DOpus.SetTimer(TEMP_CLEANUP_TIMER_ID, TEMP_CLEANUP_INTERVAL_MS))
            Log("TEMP CLEANUP TIMER COULD NOT BE STARTED");
    }
    catch (e)
    {
        Log("TEMP CLEANUP TIMER ERROR: " + e);
    }
    Log("DOpus Archive Watcher START (lang=" + USER_LANG + ")");
    return false;
}

function OnPeriodicTimer(data)
{
    if (Number(data.id) != TEMP_CLEANUP_TIMER_ID) return;
    CleanupOrphanTempFolders();
}

function OnShutdown(data)
{
    try { DOpus.KillTimer(TEMP_CLEANUP_TIMER_ID); }
    catch (e) { Log("TEMP CLEANUP TIMER STOP ERROR: " + e); }
    CleanupTasks();
    return false;
}
