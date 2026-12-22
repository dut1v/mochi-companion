# Third-party notices

## Inside the installer

| Component | License | Where |
|---|---|---|
| Electron | MIT | https://github.com/electron/electron |
| three.js | MIT | https://github.com/mrdoob/three.js |
| @pixiv/three-vrm | MIT | https://github.com/pixiv/three-vrm |
| koffi | MIT | https://github.com/Koromix/koffi |
| ollama-js | MIT | https://github.com/ollama/ollama-js |
| gray-matter | MIT | https://github.com/jonschlinkert/gray-matter |
| Live2D Cubism Core | Live2D Proprietary Software License, not MIT | https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html |
| Live2D Cubism Web Framework | Live2D Open Software License, not MIT | https://www.live2d.com/eula/live2d-open-software-license-agreement_en.html |

The two Live2D parts draw the drawn Mochi. They belong to Live2D Inc. and are not in this repository; the installer
carries them together with their license texts (`resources\licenses\live2d`).

Mochi's own model (`models/mochi.vrm`) is by dut1v under the terms written inside the file (its VRM license).
The drawn Mochi (inside the installer only) is by dut1v too and may only be used as part of this program.

## Downloaded by the first setup

These are not part of the installer: the setup window downloads them from their official sources onto your PC,
and each comes under its own license.

| Component | License | Where |
|---|---|---|
| Ollama | MIT | https://github.com/ollama/ollama |
| ornith-1.5 (the main chat model) | see its model page | https://ollama.com/library/ornith-1.5 |
| qwen3:4b-instruct (the smaller chat model) | Apache-2.0 | https://ollama.com/library/qwen3 |
| uv | MIT or Apache-2.0 | https://github.com/astral-sh/uv |
| Python (installed by uv from python-build-standalone) | PSF License and the licenses of the bundled libraries | https://www.python.org, https://github.com/astral-sh/python-build-standalone |
| faster-whisper | MIT | https://github.com/SYSTRAN/faster-whisper |
| Whisper models (Systran faster-whisper-small / -medium) | MIT | https://huggingface.co/Systran |
| FastAPI | MIT | https://github.com/fastapi/fastapi |
| uvicorn | BSD-3-Clause | https://github.com/encode/uvicorn |
| kokoro-onnx | MIT | https://github.com/thewh1teagle/kokoro-onnx |
| PyAV | BSD-3-Clause (includes FFmpeg, LGPL) | https://github.com/PyAV-Org/PyAV |
| NumPy | BSD-3-Clause | https://github.com/numpy/numpy |
| NVIDIA CUDA packages (nvidia-cublas-cu12, nvidia-cudnn-cu12), only on PCs with an NVIDIA card | NVIDIA Software License | https://pypi.org/project/nvidia-cublas-cu12/, https://pypi.org/project/nvidia-cudnn-cu12/ |
