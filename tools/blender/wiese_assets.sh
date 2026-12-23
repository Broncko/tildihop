#!/bin/sh
# Lädt die CC0-Modelle von Quaternius für die Szene „Bunte Wiese“ (Spike #19) in einen Ordner außerhalb
# des Repos. Danach: blender -b -P tools/blender/wiese_export.py -- --src <ordner> --out docs/spikes/wiese/assets
#   sh tools/blender/wiese_assets.sh <ziel-ordner>
set -e
[ -n "$1" ] || { echo "Aufruf: sh tools/blender/wiese_assets.sh <ziel-ordner>"; exit 1; }
mkdir -p "$1" && cd "$1"
[ -d nature ] || git clone -q --depth 1 --filter=blob:none --sparse https://github.com/tilakpatell/tilakverse-assets.git nature
(cd nature && git sparse-checkout set --no-cone '/quaternius/stylized-nature-megakit/glTF/*' '/quaternius/stylized-nature-megakit/License*')
[ -d show ] || git clone -q --depth 1 --filter=blob:none --sparse https://github.com/trebeljahr/quaternius-showcase.git show
(cd show && git sparse-checkout set public/glb/platformer_game_pack public/glb/animals_pack public/glb/cute_fish_pack public/glb/dinosaurs_pack)
[ -d monsters ] || git clone -q --depth 1 --filter=blob:none --sparse https://github.com/flawlesshappiness/EmotionCreatures.git monsters
(cd monsters && git sparse-checkout set --no-cone '/Assets/Quaternius/Ultimate Monsters/Flying/glTF/Dragon_Evolved.gltf' '/Assets/Quaternius/Ultimate Monsters/License.txt')
echo "Fertig: $1"
