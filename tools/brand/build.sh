#!/bin/sh
set -e
cd "$(dirname "$0")/../.."
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
"$CHROME" --headless=new --hide-scrollbars --allow-file-access-from-files --window-size=1200,630 --screenshot=public/og.png "file://$PWD/tools/brand/og.html"
"$CHROME" --headless=new --hide-scrollbars --allow-file-access-from-files --default-background-color=00000000 --window-size=1200,400 --screenshot=public/logo.png "file://$PWD/tools/brand/logo.html"
sed 's/ rx="15"//' public/favicon.svg | rsvg-convert -w 180 -h 180 -o public/apple-touch-icon.png
rsvg-convert -w 256 -h 256 public/favicon.svg -o public/icon-256.png
python3 -c "from PIL import Image; Image.open('public/icon-256.png').save('public/favicon.ico', sizes=[(16,16),(32,32),(48,48)])"
rm public/icon-256.png
