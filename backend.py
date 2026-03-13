from flask import Flask, send_from_directory, jsonify, abort
import os
import json


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MAPS_DIR = os.path.join(BASE_DIR, "maps")

app = Flask(
    __name__,
    static_folder=os.path.join(BASE_DIR, "static"),
    template_folder=BASE_DIR,
)


@app.route("/")
def index():
    # Serve the main HTML page
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/static/<path:path>")
def static_files(path):
    # Serve JS/CSS
    return send_from_directory(app.static_folder, path)


@app.route("/api/map/<map_id>")
def get_map(map_id: str):
    # Serve a single map JSON by id (filename without .json)
    filename = f"{map_id}.json"
    path = os.path.join(MAPS_DIR, filename)
    if not os.path.exists(path):
        abort(404, description="Map not found")

    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    return jsonify(data)


@app.route("/api/maps")
def list_maps():
    # List available maps with metadata (id, title, artist, difficulty)
    if not os.path.isdir(MAPS_DIR):
        return jsonify([])

    maps = []
    for filename in os.listdir(MAPS_DIR):
        if not filename.endswith(".json"):
            continue
        
        map_id = os.path.splitext(filename)[0]
        path = os.path.join(MAPS_DIR, filename)
        
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            
            maps.append({
                "id": map_id,
                "title": data.get("title", map_id),
                "artist": data.get("artist", "Unknown"),
                "difficulty": data.get("difficulty", "Normal")
            })
        except (json.JSONDecodeError, IOError) as e:
            # Skip invalid JSON files
            print(f"Warning: Could not load map {filename}: {e}")
            continue
    
    return jsonify(maps)


if __name__ == "__main__":
    # For development; in production use a proper WSGI server
    app.run(host="127.0.0.1", port=5000, debug=True)

