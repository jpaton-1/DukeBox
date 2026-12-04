#!/bin/zsh
# Double-click to start the DukeBox: runs the local server and opens the jukebox full screen.
# To quit kiosk mode in Chrome: Cmd+Q.  Close this Terminal window to stop the server.
cd "$(dirname "$0")"
PORT=8765
URL="http://127.0.0.1:$PORT/"

if ! curl -s -o /dev/null "$URL"; then
  python3 tools/serve.py $PORT &
  SERVER=$!
  trap "kill $SERVER 2>/dev/null" EXIT
  for i in {1..40}; do curl -s -o /dev/null "$URL" && break; sleep 0.25; done
fi

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
if [[ -x "$CHROME" ]]; then
  "$CHROME" --user-data-dir="$HOME/.dukebox-chrome" --kiosk --no-first-run --disable-pinch \
    --overscroll-history-navigation=0 --autoplay-policy=no-user-gesture-required "$URL" >/dev/null 2>&1 &
else
  open -a Safari "$URL"
  echo "Chrome not found: opened Safari. Use View > Enter Full Screen."
fi
echo "DukeBox running at $URL"
wait
