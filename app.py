from flask import Flask, render_template, request, jsonify
import networkx as nx
import json
import os
from datetime import datetime

app = Flask(__name__)

# ================================
#   FOLDER LƯU ĐỒ THỊ
# ================================
GRAPHS_FOLDER = "saved_graphs"
if not os.path.exists(GRAPHS_FOLDER):
    os.makedirs(GRAPHS_FOLDER)

# ================================
#   DỮ LIỆU ĐỒ THỊ TRONG BỘ NHỚ
# ================================
graph_data = {
    "graph": nx.Graph(),        # mặc định Graph (vô hướng)
    "positions": {},            # lưu tọa độ lên canvas
    "is_directed": False
}

# ================================
#   TRANG CHÍNH
# ================================
@app.route("/")
def index():
    return render_template("index.html")


# ================================
#   THÊM NODE
# ================================
@app.route("/api/add_node", methods=["POST"])
def add_node():
    data = request.json
    node_id = data.get("node_id")
    x = data.get("x", 400)
    y = data.get("y", 300)

    if not node_id:
        return jsonify({"success": False, "message": "Tên node không hợp lệ"})

    if node_id in graph_data["graph"]:
        return jsonify({"success": False, "message": "Node đã tồn tại"})

    graph_data["graph"].add_node(node_id)
    graph_data["positions"][node_id] = {"x": x, "y": y}

    return jsonify({"success": True, "message": f"Đã thêm node {node_id}"})


# ================================
#   THÊM EDGE
# ================================
@app.route("/api/add_edge", methods=["POST"])
def add_edge():
    data = request.json
    u = data.get("node1")
    v = data.get("node2")
    w = data.get("weight", 1)

    if u not in graph_data["graph"] or v not in graph_data["graph"]:
        return jsonify({"success": False, "message": "Node không tồn tại"})

    graph_data["graph"].add_edge(u, v, weight=float(w))

    return jsonify({"success": True, "message": f"Đã thêm cạnh {u}-{v}"})


# ================================
#   XÓA NODE
# ================================
@app.route("/api/remove_node", methods=["POST"])
def remove_node():
    data = request.json
    node_id = data.get("node_id")

    if node_id not in graph_data["graph"]:
        return jsonify({"success": False, "message": "Node không tồn tại"})

    graph_data["graph"].remove_node(node_id)
    graph_data["positions"].pop(node_id, None)

    return jsonify({"success": True, "message": f"Đã xóa node {node_id}"})


# ================================
#   XÓA EDGE
# ================================
@app.route("/api/remove_edge", methods=["POST"])
def remove_edge():
    data = request.json
    u = data.get("node1")
    v = data.get("node2")

    if not graph_data["graph"].has_edge(u, v):
        return jsonify({"success": False, "message": "Cạnh không tồn tại"})

    graph_data["graph"].remove_edge(u, v)

    return jsonify({"success": True, "message": f"Đã xóa cạnh {u}-{v}"})


# ================================
#   LẤY DỮ LIỆU ĐỒ THỊ (CANVAS)
# ================================
@app.route("/api/get_graph", methods=["GET"])
def get_graph():
    nodes = []
    for n in graph_data["graph"].nodes():
        p = graph_data["positions"].get(n, {"x": 400, "y": 300})
        nodes.append({"id": n, "x": p["x"], "y": p["y"]})

    edges = []
    for u, v, d in graph_data["graph"].edges(data=True):
        edges.append({"source": u, "target": v, "weight": d.get("weight", 1)})

    # stats
    g = graph_data["graph"]
    num_nodes = g.number_of_nodes()
    num_edges = g.number_of_edges()

    is_conn = False
    if num_nodes > 0:
        if graph_data["is_directed"]:
            is_conn = nx.is_weakly_connected(g)
        else:
            is_conn = nx.is_connected(g)

    stats = {
        "num_nodes": num_nodes,
        "num_edges": num_edges,
        "density": nx.density(g),
        "is_connected": is_conn
    }

    return jsonify({
        "nodes": nodes,
        "edges": edges,
        "stats": stats,
        "is_directed": graph_data["is_directed"]
    })


# ================================
#   BỐ CỤC SPRING
# ================================
@app.route("/api/spring_layout", methods=["POST"])
def spring_layout():
    g = graph_data["graph"]
    if g.number_of_nodes() == 0:
        return jsonify({"success": False, "message": "Đồ thị rỗng"})

    pos = nx.spring_layout(g, seed=42)
    for n, (x, y) in pos.items():
        graph_data["positions"][n] = {"x": (x + 1) * 400, "y": (y + 1) * 300}

    return jsonify({"success": True, "message": "Spring layout applied"})


# ================================
#   BỐ CỤC CIRCULAR
# ================================
@app.route("/api/circular_layout", methods=["POST"])
def circular_layout():
    g = graph_data["graph"]
    if g.number_of_nodes() == 0:
        return jsonify({"success": False, "message": "Đồ thị rỗng"})

    pos = nx.circular_layout(g)
    for n, (x, y) in pos.items():
        graph_data["positions"][n] = {"x": (x + 1) * 400, "y": (y + 1) * 300}

    return jsonify({"success": True, "message": "Circular layout applied"})


# ================================
#   XÓA TOÀN BỘ
# ================================
@app.route("/api/clear_all", methods=["POST"])
def clear_all():
    graph_data["graph"].clear()
    graph_data["positions"].clear()
    return jsonify({"success": True, "message": "Đã xóa toàn bộ đồ thị"})


# ================================
#   UPDATE POSITION NODE
# ================================
@app.route("/api/update_position", methods=["POST"])
def update_position():
    data = request.json
    node_id = data.get("node_id")
    x = data.get("x")
    y = data.get("y")

    if node_id not in graph_data["positions"]:
        return jsonify({"success": False})

    graph_data["positions"][node_id] = {"x": x, "y": y}
    return jsonify({"success": True})


# ================================
#   CHUYỂN ĐỒ THỊ CÓ HƯỚNG / VÔ HƯỚNG
# ================================
@app.route("/api/toggle_directed", methods=["POST"])
def toggle_directed():
    data = request.json
    new_state = data.get("is_directed", False)

    old_graph = graph_data["graph"]
    old_pos = graph_data["positions"]

    # Tạo đồ thị mới phù hợp
    g2 = nx.DiGraph() if new_state else nx.Graph()

    # Copy nodes
    g2.add_nodes_from(old_graph.nodes())

    # Copy edges (vô hướng → 2 chiều)
    for u, v, d in old_graph.edges(data=True):
        if new_state:
            g2.add_edge(u, v, **d)
            g2.add_edge(v, u, **d)
        else:
            g2.add_edge(u, v, **d)

    graph_data["graph"] = g2
    graph_data["positions"] = old_pos
    graph_data["is_directed"] = new_state

    return jsonify({"success": True, "message": "Đã chuyển chế độ đồ thị"})


# ================================
#   DỊCHKSTRA – ĐƯỜNG ĐI NGẮN NHẤT
# ================================
@app.route("/api/shortest_path", methods=["POST"])
def shortest_path():
    data = request.json
    s = data.get("source")
    t = data.get("target")

    g = graph_data["graph"]

    if s not in g or t not in g:
        return jsonify({"success": False, "message": "Node không tồn tại"})

    try:
        path = nx.shortest_path(g, s, t, weight="weight")
        dist = nx.shortest_path_length(g, s, t, weight="weight")

        return jsonify({
            "success": True,
            "path": path,
            "distance": float(dist),
            "message": f"Đường đi ngắn nhất: {' → '.join(path)} (độ dài={dist})"
        })
    except:
        return jsonify({"success": False, "message": "Không có đường đi"})


# ================================
#   BFS
# ================================
@app.route("/api/bfs", methods=["POST"])
def bfs():
    data = request.json
    start = data.get("start_node")

    g = graph_data["graph"]
    if start not in g:
        return jsonify({"success": False, "message": "Node không tồn tại"})

    visited = []
    queue = [start]
    seen = {start}

    while queue:
        u = queue.pop(0)
        visited.append(u)

        for v in sorted(list(g.neighbors(u))):
            if v not in seen:
                seen.add(v)
                queue.append(v)

    return jsonify({
        "success": True,
        "order": visited,
        "message": f"BFS Order: {', '.join(visited)}"
    })


# ================================
#   DFS
# ================================
@app.route("/api/dfs", methods=["POST"])
def dfs():
    data = request.json
    start = data.get("start_node")

    g = graph_data["graph"]
    if start not in g:
        return jsonify({"success": False, "message": "Node không tồn tại"})

    visited = []
    seen = set()

    def dfs_rec(u):
        visited.append(u)
        seen.add(u)
        for v in sorted(list(g.neighbors(u))):
            if v not in seen:
                dfs_rec(v)

    dfs_rec(start)

    return jsonify({
        "success": True,
        "order": visited,
        "message": f"DFS Order: {', '.join(visited)}"
    })


# ================================
#   KIỂM TRA BIPARTITE
# ================================
@app.route("/api/check_bipartite", methods=["GET"])
def check_bipartite():
    g = graph_data["graph"]
    try:
        color = nx.bipartite.color(g)
        return jsonify({
            "success": True,
            "is_bipartite": True,
            "color_dict": color,
            "message": "Đồ thị 2 phía"
        })
    except:
        return jsonify({
            "success": True,
            "is_bipartite": False,
            "message": "Không phải đồ thị 2 phía"
        })


# ================================
#   BIỂU DIỄN ĐỒ THỊ
# ================================
@app.route("/api/get_representations", methods=["GET"])
def get_representations():
    g = graph_data["graph"]

    nodes = sorted(list(g.nodes()))

    # adjacency matrix
    matrix = []
    for u in nodes:
        row = []
        for v in nodes:
            if g.has_edge(u, v):
                row.append(g.get_edge_data(u, v).get("weight", 1))
            else:
                row.append(0)
        matrix.append(row)

    # adjacency list
    adj_list = {}
    for u in nodes:
        adj_list[u] = []
        for v in g.neighbors(u):
            adj_list[u].append({
                "node": v,
                "weight": g.get_edge_data(u, v).get("weight", 1)
            })

    # edge list
    edges = []
    for u, v, d in g.edges(data=True):
        edges.append({
            "source": u,
            "target": v,
            "weight": d.get("weight", 1)
        })

    return jsonify({
        "success": True,
        "nodes": nodes,
        "adjacency_matrix": matrix,
        "adjacency_list": adj_list,
        "edge_list": edges,
        "is_directed": graph_data["is_directed"]
    })


# ================================
#   PRIM
# ================================
@app.route("/api/prim_mst", methods=["GET"])
def prim_mst():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        return jsonify({"success": False, "message": "Prim chỉ dùng cho đồ thị vô hướng"})

    if not nx.is_connected(g):
        return jsonify({"success": False, "message": "Đồ thị không liên thông"})

    mst = nx.minimum_spanning_tree(g, weight="weight")
    edges = []

    total = 0
    for u, v, d in mst.edges(data=True):
        w = d.get("weight", 1)
        edges.append({"source": u, "target": v, "weight": w})
        total += w

    return jsonify({
        "success": True,
        "edges": edges,
        "total_weight": total,
        "message": f"MST Prim – Tổng trọng số: {total}"
    })


# ================================
#   KRUSKAL
# ================================
@app.route("/api/kruskal_mst", methods=["GET"])
def kruskal_mst():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        return jsonify({"success": False, "message": "Kruskal chỉ dùng cho đồ thị vô hướng"})

    if not nx.is_connected(g):
        return jsonify({"success": False, "message": "Đồ thị không liên thông"})

    mst = nx.minimum_spanning_tree(g, weight="weight", algorithm="kruskal")
    edges = []
    total = 0
    for u, v, d in mst.edges(data=True):
        w = d.get("weight", 1)
        edges.append({"source": u, "target": v, "weight": w})
        total += w

    return jsonify({
        "success": True,
        "edges": edges,
        "total_weight": total,
        "message": f"MST Kruskal – Tổng trọng số: {total}"
    })


# ================================
#   EULER (FLEURY)
# ================================
@app.route("/api/eulerian_path", methods=["GET"])
def euler_path():
    g = graph_data["graph"]

    if nx.is_eulerian(g):
        path = list(nx.eulerian_circuit(g))
    elif nx.has_eulerian_path(g):
        path = list(nx.eulerian_path(g))
    else:
        return jsonify({"success": False, "message": "Không có đường đi Euler"})

    edges = [{"source": u, "target": v} for (u, v) in path]

    order = [path[0][0]] + [v for (_, v) in path]

    return jsonify({
        "success": True,
        "edges": edges,
        "path": order,
        "message": "Đường đi Euler"
    })


# ================================
#   EULER (HIERHOLZER)
# ================================
@app.route("/api/hierholzer", methods=["GET"])
def hierholzer():
    g = graph_data["graph"]

    if not nx.is_eulerian(g):
        return jsonify({"success": False, "message": "Hierholzer yêu cầu đồ thị Euler (mọi node có bậc chẵn)"})

    path = list(nx.eulerian_circuit(g))
    edges = [{"source": u, "target": v} for (u, v) in path]
    order = [path[0][0]] + [v for (_, v) in path]

    return jsonify({
        "success": True,
        "edges": edges,
        "path": order,
        "message": "Chu trình Euler (Hierholzer)"
    })


# ================================
#   FORD-FULKERSON (MAX FLOW)
# ================================
@app.route("/api/ford_fulkerson", methods=["POST"])
def ford_fulkerson():
    data = request.json
    s = data.get("source")
    t = data.get("sink")
    g = graph_data["graph"]

    if not graph_data["is_directed"]:
        return jsonify({"success": False, "message": "Max Flow yêu cầu đồ thị có hướng"})

    try:
        flow_value, flow_dict = nx.maximum_flow(g, s, t, capacity="weight")
    except:
        return jsonify({"success": False, "message": "Không thể tính luồng"})

    flow_edges = []
    for u in flow_dict:
        for v in flow_dict[u]:
            if flow_dict[u][v] > 0:
                cap = g.get_edge_data(u, v).get("weight", 1)
                flow_edges.append({
                    "source": u,
                    "target": v,
                    "flow": flow_dict[u][v],
                    "capacity": cap
                })

    return jsonify({
        "success": True,
        "max_flow": flow_value,
        "flow_edges": flow_edges,
        "message": f"Max Flow = {flow_value}"
    })
# ================================
#   EXPORT GRAPH -> JSON
# ================================
@app.route("/api/export_graph", methods=["GET"])
def export_graph():
    g = graph_data["graph"]

    # Lấy nodes
    nodes = []
    for n in g.nodes():
        pos = graph_data["positions"].get(n, {"x": 400, "y": 300})
        nodes.append({
            "id": n,
            "x": pos["x"],
            "y": pos["y"]
        })

    # Lấy edges
    edges = []
    for u, v, d in g.edges(data=True):
        edges.append({
            "source": u,
            "target": v,
            "weight": d.get("weight", 1)
        })

    # Gói dữ liệu
    data = {
        "nodes": nodes,
        "edges": edges,
        "is_directed": graph_data["is_directed"]
    }

    return jsonify({"success": True, "data": data})

# ================================
#   IMPORT GRAPH FROM JSON
# ================================
@app.route("/api/import_graph", methods=["POST"])
def import_graph():
    data = request.json

    if not data:
        return jsonify({"success": False, "message": "Không nhận được JSON"})

    nodes = data.get("nodes", [])
    edges = data.get("edges", [])
    is_directed = data.get("is_directed", False)

    # Tạo graph mới phù hợp
    g = nx.DiGraph() if is_directed else nx.Graph()

    positions = {}

    # Thêm nodes
    for n in nodes:
        node_id = n.get("id")
        x = n.get("x", 400)
        y = n.get("y", 300)

        if node_id is None:
            continue

        g.add_node(node_id)
        positions[node_id] = {"x": x, "y": y}

    # Thêm edges
    for e in edges:
        u = e.get("source")
        v = e.get("target")
        w = float(e.get("weight", 1))

        if u and v:
            g.add_edge(u, v, weight=w)

    # Gán vào graph chính
    graph_data["graph"] = g
    graph_data["positions"] = positions
    graph_data["is_directed"] = is_directed

    return jsonify({
        "success": True,
        "message": "Đã import đồ thị thành công",
        "nodes": len(nodes),
        "edges": len(edges)
    })



# ================================
#   CHẠY
# ================================
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)

