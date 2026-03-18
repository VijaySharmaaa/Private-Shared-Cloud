# Installing Face Recognition (InsightFace)

Face recognition requires `insightface` which needs to be compiled from source on Windows. This requires Microsoft Visual C++ Build Tools.

## Option 1: Install C++ Build Tools (Recommended)

1. **Download Microsoft C++ Build Tools:**
   - Visit: https://visualstudio.microsoft.com/visual-cpp-build-tools/
   - Download and run the installer

2. **During installation, select:**
   - "Desktop development with C++" workload
   - This includes the MSVC compiler and Windows SDK

3. **After installation, restart your terminal/command prompt**

4. **Install insightface:**
   ```powershell
   cd backend
   venv\Scripts\activate
   pip install insightface==0.7.3
   ```

## Option 2: Use Pre-built Wheel (If Available)

Sometimes pre-built wheels are available. Try:
```powershell
pip install insightface --only-binary :all:
```

If that doesn't work, you'll need Option 1.

## Option 3: Skip Face Recognition (Temporary)

The system will work without face recognition. You can:
- Upload and view photos/videos
- Use collections
- Use timeline
- Everything except face recognition

To skip face recognition:
1. Comment out `insightface` in `requirements.txt` (already done)
2. Install other dependencies: `pip install -r requirements.txt`
3. Face recognition tasks will be skipped automatically

## Verify Installation

After installing, test it:
```python
python
>>> import insightface
>>> print("InsightFace installed successfully!")
```

## Troubleshooting

### "Microsoft Visual C++ 14.0 or greater is required"
- Install Microsoft C++ Build Tools (see Option 1)
- Make sure to restart your terminal after installation

### "cl.exe not found"
- The C++ Build Tools are not in your PATH
- Restart your terminal
- Or add Visual Studio tools to PATH manually

### Build still fails
- Try: `pip install insightface --no-build-isolation`
- Or use a different Python version (3.10 or 3.11 recommended)

## Alternative: Use Docker (Advanced)

If you have Docker installed, you can use a Linux container which has pre-built wheels available.

