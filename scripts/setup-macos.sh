#!/bin/bash
# Run as your regular user; individual installers may request administrator approval.
set -euo pipefail
MODEL='huihui_ai/qwen3.5-abliterated:4B'
export PATH="/opt/homebrew/bin:/usr/local/bin:/Applications/Ollama.app/Contents/Resources:/Applications/Wireshark.app/Contents/MacOS:$PATH"
if [[ "$(uname -s)" != Darwin ]]; then echo "This setup command is for macOS. See README for Linux."; exit 1; fi
if [[ "$(id -u)" == 0 ]]; then echo "Run as your own user, not root."; exit 1; fi
echo "CyberChest setup: Nmap, Wireshark/TShark, capture permissions, Ollama and a 3.3 GB community-modified local AI model."
echo "The model has reduced refusal behavior. Review output and run only authorized tests."
echo "Existing CyberChest project data will not be changed."
if ! command -v brew >/dev/null; then
  echo "Homebrew is missing. This will launch the official Homebrew installer."
  read -r -p "Continue with Homebrew installation? [y/N] " answer
  [[ "$answer" =~ ^[Yy]$ ]] || exit 1
  installer="$(mktemp)"
  trap 'rm -f "$installer"' EXIT
  curl --fail --silent --show-error --location https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$installer"
  /bin/bash "$installer"
  rm -f "$installer"; trap - EXIT
fi
command -v brew >/dev/null || { echo "Homebrew is not available. Follow brew.sh instructions and retry."; exit 1; }
if ! command -v nmap >/dev/null; then brew install nmap; else echo "Nmap already installed."; fi
if ! command -v tshark >/dev/null; then brew install wireshark; else echo "TShark already installed."; fi
if ! brew list --cask wireshark-app >/dev/null 2>&1 && ! brew list --cask wireshark-chmodbpf >/dev/null 2>&1; then
  echo "Installing macOS packet capture permissions (may require administrator approval)."
  brew install --cask wireshark-chmodbpf
  echo "Restart your Mac to activate packet capture permissions."
fi
if ! command -v ollama >/dev/null; then brew install --cask ollama-app; else echo "Ollama already installed."; fi
export OLLAMA_HOST=127.0.0.1:11434
if ! curl --noproxy '*' --fail --silent http://127.0.0.1:11434/api/tags >/dev/null; then
  if [[ -d /Applications/Ollama.app ]]; then open -a /Applications/Ollama.app
  elif brew list --formula ollama >/dev/null 2>&1; then brew services start ollama
  else
    echo "Start Ollama manually with 'ollama serve' in another Terminal, then run this setup again."
    exit 1
  fi
  for ((i=0;i<60;i++)); do
    if curl --noproxy '*' --fail --silent http://127.0.0.1:11434/api/tags >/dev/null; then break; fi
    sleep 1
  done
fi
curl --noproxy '*' --fail --silent http://127.0.0.1:11434/api/tags >/dev/null || { echo "Ollama did not start. Open its application and retry."; exit 1; }
if ollama show "$MODEL" >/dev/null 2>&1; then echo "4B model already downloaded."; else ollama pull "$MODEL"; fi
echo "Checking tool versions:"
nmap --version | sed -n '1p'
tshark --version | sed -n '1p'
ollama --version
echo "Setup complete. Open CyberChest > AI Assistant > Refresh. Restart macOS if the capture helper was installed."
echo "Chat is local. CyberChest gives the model its own live application context; no custom Modelfile is necessary."
