# DOpusArchiveEdit
Directory Opus script add-in that watches files opened from archives and offers to save modified files back into the original archive.

<img width="632" height="439" alt="DOpusArchiveEdit" src="https://github.com/user-attachments/assets/d3a166dd-b78b-4386-ab3a-e7e85971d292" />

---

Directory Opus lets you open any archive like a folder, but when you open a file from there and edit it, DOpus doesn't save it back to the archive; the edited file just stays in Temp.
This script allows you to save the edited file back to the archive seamlessly.

The script intercepts double-clicks on files inside archives. It extracts the selected archive member to a private temporary working copy, opens that copy through the normal Directory Opus file-type action, and watches the temporary file for modifications.
When a stable change is detected, the user is asked whether the new version should be written back into the original archive.

**Author:** CYTEKU  
**License:** BSD Zero Clause License (0BSD) - do whatever you want, I don't care.


## Installation

### Method 1: Manual
1. Save the code as `DOpusArchiveEdit.js` (in UTF-8 with BOM) to:
   `C:\Users\USERNAME\AppData\Roaming\GPSoftware\Directory Opus\Script AddIns`
   (Simply enter /scripts into the Location Bar).
2. Restart Directory Opus.
   
### Method 2: Through DOpus UI
1. Save the script file with the `.js` extension (in UTF-8 with BOM).
2. In Directory Opus, open Script Management. You can open it from the **Settings** menu, or use the command `Prefs SCRIPTS`.
3. Install the script using the **Install** command and select this `.js` file. You can also simply drag and drop the script file onto the Script Management window.
4. Make sure the script is enabled in the script list.
5. The script will initialize automatically. No toolbar button or manual command is required.

---

This script was made for Directory Opus 13+ for Windows. I have no idea if it works on other systems.

The script has 2 built-in languages: EN and RU. It selects between them using the current Directory Opus interface language. SAVE IN UTF-8 WITH BOM for proper Non-ASCII letters!

If you want to translate the dialog boxes into any other language, just ask any AI to add your language to the script's language block - it's very simple.


## Design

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


## History

I recently switched to Directory Opus after using Total Commander for 20 years, and while many things in DOpus are much more advanced than in TC, a few details caused me serious inconvenience (batch file renaming is just trash, and configuring the mouse to work like in TC is simply impossible). But the biggest surprise for me was that DOpus allows you to seamlessly enter archives like folders and open files from them, yet changes made to these files are not saved. I was even more astonished when I found out that this issue is already 15 years old, and no one intends to do anything about it. I spent 3 hours with ChatGPT and created a script that fixes this problem. I have no plans to maintain or update it - it works great for me, and I hope it does for you too.


## Design (for nerds)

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

