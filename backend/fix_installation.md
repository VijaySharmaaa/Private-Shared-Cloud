# Fixing "File is being used by another process" Error

This error occurs when files are locked by:
- Running Python processes
- Antivirus/Windows Defender scanning
- File Explorer with temp directory open
- Other processes accessing the files

## Quick Fix Steps

1. **Close all Python processes:**
   - Press `Ctrl+Shift+Esc` to open Task Manager
   - Look for any `python.exe` or `pythonw.exe` processes
   - End those processes

2. **Close your IDE/Editor:**
   - Close VS Code, PyCharm, or any editor that might have Python files open
   - This ensures no file locks

3. **Close the terminal:**
   - Close the current PowerShell/Command Prompt window

4. **Reopen terminal and try again:**
   ```powershell
   cd F:\Scripting\backend
   .venv\Scripts\activate
   pip install -r requirements.txt
   ```

## Alternative: Install in a new terminal

Open a **fresh** PowerShell window and run:
```powershell
cd F:\Scripting\backend
.venv\Scripts\activate
pip install -r requirements.txt
```

## If still failing:

1. **Check for Python processes:**
   ```powershell
   Get-Process python* | Stop-Process -Force
   ```

2. **Wait 30-60 seconds** for antivirus/file locks to release

3. **Try installing insightface separately:**
   ```powershell
   pip install insightface==0.7.3
   ```

## Alternative: Install Core Dependencies First

Use the workaround script to install everything except insightface first:

```powershell
cd backend
.\install_with_workaround.bat
```

Or manually:
```powershell
cd backend
venv\Scripts\activate
pip install -r requirements-core.txt
# Then try insightface separately later
pip install insightface==0.7.3
```

## Antivirus/Windows Defender Issue

If the error persists, it's likely Windows Defender or antivirus scanning the temp files:

1. **Temporarily disable real-time protection** (Settings > Windows Security > Virus & threat protection)
2. **Try installation again**
3. **Re-enable protection after installation**

Or add an exclusion for:
- `C:\Users\<YourUser>\AppData\Local\Temp\pip-*`

## Note

Good news: `insightface` was successfully built! The error is just about installing OpenCV because a file is locked. Once you close the processes, the installation should complete successfully.

