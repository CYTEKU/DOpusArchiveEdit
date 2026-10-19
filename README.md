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
2. Restart Directory Opus.
   
### Method 2: Through DOpus UI
1. Save the script file with the `.js` extension (in UTF-8 with BOM).
2. In Directory Opus, open Script Management. You can open it from the **Settings** menu, or use the command `Prefs SCRIPTS`.
3. Install the script using the **Install** command and select this `.js` file. You can also simply drag and drop the script file onto the Script Management window.
4. Make sure the script is enabled in the script list.
5. The script will initialize automatically. No toolbar button or manual command is required.

---

This script was made for Directory Opus 13+ for Windows. I have no idea if it works on other systems.

The script has 2 languages built-in: EN and RU, automatically detecting them based on your system settings. SAVE IN UTF-8 WITH BOM for proper Non-ASCII letters!

If you want to translate the dialog boxes into any other language, just ask any AI to add your language to the script's language block - it's very simple.


## Design

1. A double-click on a file inside an archive is detected by `OnDoubleClick()`.
2. `GetArchiveInfo()` identifies the physical archive and inner member path.
3. An existing task is reused when possible; stale tasks are removed.
4. Otherwise the member is copied to a private directory below `%TEMP%`.
5. The temporary file is opened with `FileType ACTION=open` and watched with `FSUtil.WatchChanges("isw")`.
6. Filesystem events are only triggers. Size and last-write time are checked first, then SHA-256 is calculated after the file settles.
7. A confirmation dialog is shown for a stable modified file.
8. **Yes** writes the current stable version back with `Copy FORCE`. **No** keeps the watcher active and acknowledges that version until the next modification.
9. Changes made while the dialog is open are rechecked after it closes, with a bounded number of post-dialog rechecks.
10. Stale tasks cancel their watchers and remove their private task folders.
11. Shutdown cancels watchers but leaves task folders alone because an external editor may still have an open handle. Old orphan folders are cleaned at initialization after a safe retention period.


## History

I recently switched to Directory Opus after using Total Commander for 20 years, and while many things in DOpus are much more advanced than in TC, a few details caused me serious inconvenience (batch file renaming is just trash, and configuring the mouse to work like in TC is simply impossible). But the biggest surprise for me was that DOpus allows you to seamlessly enter archives like folders and open files from them, yet changes made to these files are not saved. I was even more astonished when I found out that this issue is already 15 years old, and no one intends to do anything about it. I spent 3 hours with ChatGPT and created a script that fixes this problem. I have no plans to maintain or update it - it works great for me, and I hope it does for you too.


## Design (for nerds)

The script deliberately separates the archive member from the file being edited. Directory Opus exposes archive contents through a virtual filesystem, while editors normally need a real filesystem file. The script therefore creates a private temp working copy, opens it with the normal `FileType ACTION=open` handler, and watches only that real file. The archive is modified only after explicit confirmation.

### 1. Archive Member Detection
`OnDoubleClick()` first rejects directories and non-archive tabs, then `GetArchiveInfo()` walks `item.realpath` upward until Opus identifies the nearest archive container. The remainder is the normalized inner member path. This avoids hard-coding a particular archive format.

### 2. Task Identity and Reuse
Each opened member is represented by a task in `Script.vars`, keyed by its watcher ID. The task stores the temp file/folder, physical archive, inner path, accepted signature, and other state. `FindTask()` reuses an existing temp copy for the same archive/member. If its temp file has vanished, the task is stale: the watcher is cancelled, state is removed, and the private folder is deleted.

### 3. Temp Copy and Open
A unique child folder under `%TEMP%\DOpusArchiveEdit` is created and the archive member is copied there. The expected filename is checked first; `FindFileByName()` recursively handles extraction layouts that preserve subdirectories. Read-Only is cleared, then the temp file is opened with `FileType ACTION=open`.

### 4. File Watching and Change Verification
`FSUtil.WatchChanges()` monitors the single temp file with `isw` (single-file, size, last-write-time). Events are triggers, not proof of a content change. The quick signature is size + last-write time. After a delay the quick signature must settle; only then is SHA-256 calculated. The quick signature is checked once more after hashing, so a file that changes during hashing is not accepted as stable.

### 5. Confirmation and Write-Back
A stable modified file opens a custom XML confirmation dialog showing the inner member and physical archive separately. **Yes** performs a final quick-signature check; if the file changed during the dialog, the newest stable version is used. `Copy FORCE` writes it back to the member's archive directory. Success advances the accepted signature; failure leaves the old baseline because the archive still contains the previous version.

**No/Close** acknowledges the exact stable version but keeps watching for later edits. Filesystem events that occur while the dialog is open are blocked by an in-memory busy flag, and the file is rechecked after the dialog closes. Post-dialog rechecking is bounded to avoid endless recursive processing. 
The busy flag is persisted in `Script.vars` so filesystem events received while the confirmation dialog is open can see that the task is already being processed. The busy flag is cleared before the final state update. If the final state update fails twice, the watcher is cancelled to prevent a stale `busy=true` state from permanently blocking future events.

### 6. Cleanup and Lifecycle
Removing a task cancels its watcher, deletes its `Script.vars` entry, and removes its private temp folder. During `OnInit`, existing watchers are cancelled; their folders are preserved because an external editor may still hold an open file handle. Old orphan task folders matching the script's naming scheme are deleted only when they are outside the protected set and older than `ORPHAN_FOLDER_MAX_AGE_MS`. 

The normal task lifecycle is:
`archive member` -> `task/temp copy` -> `watcher` -> `edit event` -> `settle/hash` -> `confirmation` -> `optional write-back` -> `new baseline` -> `continue watching`.

---

