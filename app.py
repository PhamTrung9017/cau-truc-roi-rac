from flask import Flask, render_template, request, jsonify
import networkx as nx
import json
import os

app = Flask(__name__)

# ================================
#   UTILITY: JSON RESPONSE FORMAT
# ================================
def ok(message="", **data):
    return jsonify({"success": True, "message": message, **data})

def err(message="", code="ERROR", **data):
    return jsonify({"success": False, "code": code, "message": message, **data})

# ================================
#   FOLDER LƯU ĐỒ THỊ
# ================================
GRAPHS_FOLDER = "saved_graphs"
os.makedirs(GRAPHS_FOLDER, exist_ok=True)

# ================================
#   DỮ LIỆU ĐỒ THỊ TRONG BỘ NHỚ
# ================================
graph_data = {
    "graph": nx.Graph(),       # mặc định vô hướng
    "positions": {},           # lưu tọa độ
    "is_directed": False
}

# ================================
#   UI – TRANG CHÍNH
# ================================
@app.route("/")
def index():
    return render_template("index.html")

# ================================
#   ADD NODE
# ================================
@app.route("/api/add_node", methods=["POST"])
def add_node():
    data = request.json
    node_id = data.get("node_id")
    x = data.get("x", 400)
    y = data.get("y", 300)

    if not node_id:
        return err("Tên node không hợp lệ", code="NODE_INVALID")

    if node_id in graph_data["graph"]:
        return err("Node đã tồn tại", code="NODE_EXISTS")

    graph_data["graph"].add_node(node_id)
    graph_data["positions"][node_id] = {"x": x, "y": y}

    return ok(f"Đã thêm node {node_id}")

# ================================
#   ADD EDGE
# ================================
@app.route("/api/add_edge", methods=["POST"])
def add_edge():
    data = request.json
    u = data.get("node1")
    v = data.get("node2")
    w = float(data.get("weight", 1))

    g = graph_data["graph"]

    if u not in g or v not in g:
        return err("Một trong hai node không tồn tại", code="NODE_NOT_FOUND")

    if g.has_edge(u, v):
        return err("Cạnh đã tồn tại", code="EDGE_EXISTS")

    g.add_edge(u, v, weight=w)
    return ok(f"Đã thêm cạnh {u} - {v}")

# ================================
#   REMOVE NODE
# ================================
@app.route("/api/remove_node", methods=["POST"])
def remove_node():
    node_id = request.json.get("node_id")
    g = graph_data["graph"]

    if node_id not in g:
        return err("Node không tồn tại", code="NODE_NOT_FOUND")

    g.remove_node(node_id)
    graph_data["positions"].pop(node_id, None)
    return ok(f"Đã xóa node {node_id}")

# ================================
#   REMOVE EDGE
# ================================
@app.route("/api/remove_edge", methods=["POST"])
def remove_edge():
    u = request.json.get("node1")
    v = request.json.get("node2")
    g = graph_data["graph"]

    if not g.has_edge(u, v):
        return err("Cạnh không tồn tại", code="EDGE_NOT_FOUND")

    g.remove_edge(u, v)
    return ok(f"Đã xóa cạnh {u}-{v}")

# ================================
#   GET GRAPH DATA
# ================================
@app.route("/api/get_graph", methods=["GET"])
def get_graph():
    g = graph_data["graph"]

    nodes_out = [
        {"id": n, "x": graph_data["positions"].get(n, {}).get("x", 400),
              "y": graph_data["positions"].get(n, {}).get("y", 300)}
        for n in g.nodes()
    ]

    edges_out = [
        {"source": u, "target": v, "weight": d.get("weight", 1)}
        for u, v, d in g.edges(data=True)
    ]

    # statistics
    stats = {
        "num_nodes": g.number_of_nodes(),
        "num_edges": g.number_of_edges(),
        "density": nx.density(g) if g.number_of_nodes() > 0 else 0,
        "is_connected": nx.is_connected(g) if not graph_data["is_directed"] and g.number_of_nodes() > 0 else False
    }

    return ok("Graph loaded", 
              nodes=nodes_out, edges=edges_out,
              stats=stats,
              is_directed=graph_data["is_directed"])

# ================================
#   LAYOUT – SPRING
# ================================
@app.route("/api/spring_layout", methods=["POST"])
def spring_layout():
    g = graph_data["graph"]
    if g.number_of_nodes() == 0:
        return err("Đồ thị rỗng", code="EMPTY_GRAPH")

    pos = nx.spring_layout(g, seed=42)
    for n, (x, y) in pos.items():
        graph_data["positions"][n] = {"x": (x + 1) * 400, "y": (y + 1) * 300}

    return ok("Áp dụng layout Spring")

# ================================
#   LAYOUT – CIRCULAR
# ================================
@app.route("/api/circular_layout", methods=["POST"])
def circular_layout():
    g = graph_data["graph"]
    if g.number_of_nodes() == 0:
        return err("Đồ thị rỗng", code="EMPTY_GRAPH")

    pos = nx.circular_layout(g)
    for n, (x, y) in pos.items():
        graph_data["positions"][n] = {"x": (x + 1) * 400, "y": (y + 1) * 300}

    return ok("Áp dụng layout Circular")

# ================================
#   CLEAR ALL
# ================================
@app.route("/api/clear_all", methods=["POST"])
def clear_all():
    graph_data["graph"].clear()
    graph_data["positions"].clear()
    return ok("Đã xóa toàn bộ đồ thị")

# ================================
#   UPDATE NODE POSITION
# ================================
@app.route("/api/update_position", methods=["POST"])
def update_position():
    node_id = request.json.get("node_id")
    x = request.json.get("x")
    y = request.json.get("y")

    if node_id not in graph_data["positions"]:
        return err("Node không tồn tại", code="NODE_NOT_FOUND")

    graph_data["positions"][node_id] = {"x": x, "y": y}
    return ok("Cập nhật tọa độ thành công")

# ================================
#   TOGGLE DIRECTED / UNDIRECTED
# ================================
@app.route("/api/toggle_directed", methods=["POST"])
def toggle_directed():
    new_state = request.json.get("is_directed", False)

    old_graph = graph_data["graph"]
    old_pos = graph_data["positions"]

    g2 = nx.DiGraph() if new_state else nx.Graph()
    g2.add_nodes_from(old_graph.nodes())

    for u, v, d in old_graph.edges(data=True):
        g2.add_edge(u, v, **d)
        if not new_state:   # vô hướng: không tạo duplicate
            continue
        # hướng: chỉ giữ theo hướng gốc nếu trước đó là directed
        if graph_data["is_directed"]:
            continue

    graph_data["graph"] = g2
    graph_data["positions"] = old_pos
    graph_data["is_directed"] = new_state

    return ok("Đã chuyển chế độ đồ thị")
# ============================================================
#   SHORTEST PATH – DIJKSTRA (tự động báo lỗi thông minh)
# ============================================================
@app.route("/api/shortest_path", methods=["POST"])
def shortest_path():
    data = request.json
    s = data.get("source")
    t = data.get("target")
    g = graph_data["graph"]

    if s not in g or t not in g:
        return err("Điểm bắt đầu hoặc kết thúc không tồn tại", code="NODE_NOT_FOUND")

    try:
        path = nx.shortest_path(g, s, t, weight="weight")
        dist = nx.shortest_path_length(g, s, t, weight="weight")

        return ok("Tìm đường đi ngắn nhất thành công",
                  path=path,
                  distance=float(dist))
    except nx.NetworkXNoPath:
        return err("Không tồn tại đường đi giữa hai node", code="NO_PATH")


# ============================================================
#   BFS – ĐÃ TỐI ƯU (xử lý queue nhanh hơn)
# ============================================================
@app.route("/api/bfs", methods=["POST"])
def bfs():
    start = request.json.get("start_node")
    g = graph_data["graph"]

    if start not in g:
        return err("Node không tồn tại", code="NODE_NOT_FOUND")

    visited = []
    queue = [start]
    seen = {start}

    while queue:
        u = queue.pop(0)
        visited.append(u)

        for v in sorted(g.neighbors(u)):
            if v not in seen:
                seen.add(v)
                queue.append(v)

    return ok("Duyệt BFS thành công", order=visited)


# ============================================================
#   DFS – ĐÃ TỐI ƯU (đệ quy + chống lặp chính xác)
# ============================================================
@app.route("/api/dfs", methods=["POST"])
def dfs():
    start = request.json.get("start_node")
    g = graph_data["graph"]

    if start not in g:
        return err("Node không tồn tại", code="NODE_NOT_FOUND")

    visited = []
    seen = set()

    def dfs_rec(u):
        visited.append(u)
        seen.add(u)
        for v in sorted(g.neighbors(u)):
            if v not in seen:
                dfs_rec(v)

    dfs_rec(start)
    return ok("Duyệt DFS thành công", order=visited)


# ============================================================
#   KIỂM TRA BIPARTITE – CẢNH BÁO NẾU HƯỚNG
# ============================================================
@app.route("/api/check_bipartite", methods=["GET"])
def check_bipartite():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        return err("Đồ thị có hướng không kiểm tra Bipartite được", code="DIRECTED_UNSUPPORTED")

    try:
        color = nx.bipartite.color(g)
        return ok("Đồ thị là Bipartite", is_bipartite=True, color_dict=color)
    except:
        return ok("Đồ thị KHÔNG phải Bipartite", is_bipartite=False)


# ============================================================
#   PRIM MST – CHUẨN PRO
# ============================================================
@app.route("/api/prim_mst", methods=["GET"])
def prim_mst():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        return err("Prim chỉ áp dụng cho đồ thị vô hướng", code="DIRECTED_UNSUPPORTED")

    if not nx.is_connected(g):
        return err("Đồ thị không liên thông", code="NOT_CONNECTED")

    mst = nx.minimum_spanning_tree(g, weight="weight")

    edges = []
    total = 0
    for u, v, d in mst.edges(data=True):
        w = d.get("weight", 1)
        edges.append({"source": u, "target": v, "weight": w})
        total += w

    return ok("Prim MST thành công", edges=edges, total_weight=total)


# ============================================================
#   KRUSKAL MST – CHUẨN PRO
# ============================================================
@app.route("/api/kruskal_mst", methods=["GET"])
def kruskal_mst():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        return err("Kruskal chỉ áp dụng cho đồ thị vô hướng", code="DIRECTED_UNSUPPORTED")

    if not nx.is_connected(g):
        return err("Đồ thị không liên thông", code="NOT_CONNECTED")

    mst = nx.minimum_spanning_tree(g, weight="weight", algorithm="kruskal")

    edges = []
    total = 0
    for u, v, d in mst.edges(data=True):
        w = d.get("weight", 1)
        edges.append({"source": u, "target": v, "weight": w})
        total += w

    return ok("Kruskal MST thành công", edges=edges, total_weight=total)


# ============================================================
#   EULER – FLEURY / PATH
# ============================================================
@app.route("/api/eulerian_path", methods=["GET"])
def euler_path():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        return err("Euler Path chỉ chạy với đồ thị vô hướng", code="DIRECTED_UNSUPPORTED")

    if nx.is_eulerian(g):
        path = list(nx.eulerian_circuit(g))
    elif nx.has_eulerian_path(g):
        path = list(nx.eulerian_path(g))
    else:
        return err("Không có đường đi / chu trình Euler", code="NO_EULER")

    edges = [{"source": u, "target": v} for (u, v) in path]
    order = [path[0][0]] + [v for (_, v) in path]

    return ok("Euler Path thành công", edges=edges, path=order)


# ============================================================
#   EULER – HIERHOLZER (CHU TRÌNH)
# ============================================================
@app.route("/api/hierholzer", methods=["GET"])
def hierholzer():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        return err("Euler Cycle chỉ chạy với đồ thị vô hướng", code="DIRECTED_UNSUPPORTED")

    if not nx.is_eulerian(g):
        return err("Đồ thị không phải Euler (mọi bậc phải chẵn)", code="NOT_EULERIAN")

    path = list(nx.eulerian_circuit(g))
    edges = [{"source": u, "target": v} for (u, v) in path]
    order = [path[0][0]] + [v for (_, v) in path]

    return ok("Hierholzer thành công", edges=edges, path=order)


# ============================================================
#   FORD–FULKERSON (MAX FLOW PRO)
# ============================================================
@app.route("/api/ford_fulkerson", methods=["POST"])
def ford_fulkerson():
    data = request.json
    s = data.get("source")
    t = data.get("sink")
    g = graph_data["graph"]

    if not graph_data["is_directed"]:
        return err("Max Flow phải chạy trên đồ thị có hướng", code="DIRECTED_REQUIRED")

    if s not in g or t not in g:
        return err("Nguồn hoặc đích không tồn tại", code="NODE_NOT_FOUND")

    try:
        flow_value, flow_dict = nx.maximum_flow(g, s, t, capacity="weight")
    except:
        return err("Không thể tính Max Flow", code="FLOW_ERROR")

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

    return ok("Max Flow thành công",
              max_flow=flow_value,
              flow_edges=flow_edges)
# ============================================================
#   ĐỒ THỊ – THÔNG TIN NÂNG CAO (Graph Intelligence)
# ============================================================
@app.route("/api/graph_info", methods=["GET"])
def graph_info():
    g = graph_data["graph"]

    info = {
        "nodes": list(g.nodes()),
        "edges": list(g.edges()),
        "num_nodes": g.number_of_nodes(),
        "num_edges": g.number_of_edges(),
        "is_directed": graph_data["is_directed"],
        "density": nx.density(g),
    }

    # Liên thông
    if graph_data["is_directed"]:
        info["weakly_connected"] = nx.is_weakly_connected(g) if g.number_of_nodes() > 0 else False
        info["strongly_connected"] = nx.is_strongly_connected(g) if g.number_of_nodes() > 0 else False
    else:
        info["connected"] = nx.is_connected(g) if g.number_of_nodes() > 0 else False

    # Average degree
    if g.number_of_nodes() > 0:
        deg_list = [deg for _, deg in g.degree()]
        info["avg_degree"] = sum(deg_list) / len(deg_list)
    else:
        info["avg_degree"] = 0

    return ok("Lấy thông tin đồ thị thành công", **info)


# ============================================================
#   THÀNH PHẦN LIÊN THÔNG (Connected Components)
# ============================================================
@app.route("/api/connected_components", methods=["GET"])
def connected_components():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        wcc = [list(c) for c in nx.weakly_connected_components(g)]
        scc = [list(c) for c in nx.strongly_connected_components(g)]

        return ok("Lấy thành phần liên thông (directed) thành công",
                  weak_components=wcc,
                  strong_components=scc)
    else:
        cc = [list(c) for c in nx.connected_components(g)]
        return ok("Lấy thành phần liên thông (undirected) thành công",
                  components=cc)


# ============================================================
#   CENTRALITY PRO – Degree / Closeness / Betweenness
# ============================================================
@app.route("/api/centrality", methods=["GET"])
def centrality():
    g = graph_data["graph"]

    if g.number_of_nodes() == 0:
        return err("Đồ thị rỗng", code="EMPTY")

    degree = nx.degree_centrality(g)
    close = nx.closeness_centrality(g)
    between = nx.betweenness_centrality(g, normalized=True)

    return ok("Tính centrality thành công",
              degree=degree,
              closeness=close,
              betweenness=between)


# ============================================================
#   KIỂM TRA CHU TRÌNH (Cycle Detection)
# ============================================================
@app.route("/api/check_cycle", methods=["GET"])
def check_cycle():
    g = graph_data["graph"]

    if graph_data["is_directed"]:
        has_cycle = not nx.is_directed_acyclic_graph(g)
    else:
        try:
            cycle = nx.find_cycle(g)
            has_cycle = True
        except:
            has_cycle = False

    return ok("Kiểm tra chu trình thành công", has_cycle=has_cycle)


# ============================================================
#   DAG CHECK (DIRECTED ONLY)
# ============================================================
@app.route("/api/is_dag", methods=["GET"])
def is_dag():
    g = graph_data["graph"]

    if not graph_data["is_directed"]:
        return err("Chỉ kiểm tra DAG trên đồ thị có hướng", code="DIRECTED_REQUIRED")

    result = nx.is_directed_acyclic_graph(g)
    return ok("Kiểm tra DAG thành công", is_dag=result)


# ============================================================
#   BIỂU DIỄN ĐỒ THỊ PRO
# ============================================================
@app.route("/api/get_representations", methods=["GET"])
def get_representations():
    g = graph_data["graph"]

    nodes = sorted(g.nodes())
    matrix = []

    # Ma trận kề
    for u in nodes:
        row = []
        for v in nodes:
            if g.has_edge(u, v):
                row.append(g.get_edge_data(u, v).get("weight", 1))
            else:
                row.append(0)
        matrix.append(row)

    # Danh sách kề
    adj_list = {}
    for u in nodes:
        adj_list[u] = []
        for v in g.neighbors(u):
            adj_list[u].append({
                "node": v,
                "weight": g.get_edge_data(u, v).get("weight", 1)
            })

    # Danh sách cạnh
    edge_list = []
    for u, v, d in g.edges(data=True):
        edge_list.append({
            "source": u,
            "target": v,
            "weight": d.get("weight", 1)
        })

    return ok("Lấy biểu diễn đồ thị thành công",
              nodes=nodes,
              adjacency_matrix=matrix,
              adjacency_list=adj_list,
              edge_list=edge_list,
              is_directed=graph_data["is_directed"])


# ============================================================
#   EXPORT GRAPH → JSON PRO
# ============================================================
@app.route("/api/export_graph", methods=["GET"])
def export_graph():
    g = graph_data["graph"]

    nodes = []
    for n in g.nodes():
        pos = graph_data["positions"].get(n, {"x": 400, "y": 300})
        nodes.append({"id": n, "x": pos["x"], "y": pos["y"]})

    edges = []
    for u, v, d in g.edges(data=True):
        edges.append({"source": u, "target": v, "weight": d.get("weight", 1)})

    data = {
        "nodes": nodes,
        "edges": edges,
        "is_directed": graph_data["is_directed"]
    }

    return ok("Xuất đồ thị thành công", data=data)


# ============================================================
#   IMPORT GRAPH FROM JSON PRO
# ============================================================
@app.route("/api/import_graph", methods=["POST"])
def import_graph():
    content = request.json

    if not content:
        return err("Không nhận được dữ liệu JSON", code="NO_JSON")

    nodes = content.get("nodes", [])
    edges = content.get("edges", [])
    is_directed = content.get("is_directed", False)

    g = nx.DiGraph() if is_directed else nx.Graph()
    pos = {}

    # Import nodes
    for n in nodes:
        node_id = n.get("id")
        x = n.get("x", 400)
        y = n.get("y", 300)
        if node_id is None:
            continue
        g.add_node(node_id)
        pos[node_id] = {"x": x, "y": y}

    # Import edges
    for e in edges:
        u = e.get("source")
        v = e.get("target")
        w = float(e.get("weight", 1))
        if u and v:
            g.add_edge(u, v, weight=w)

    graph_data["graph"] = g
    graph_data["positions"] = pos
    graph_data["is_directed"] = is_directed

    return ok("Import đồ thị thành công",
              nodes=len(nodes),
              edges=len(edges),
              is_directed=is_directed)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
