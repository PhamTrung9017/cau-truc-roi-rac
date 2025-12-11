// =======================================================
// PHẦN 1 — BIẾN TOÀN CỤC & UI CƠ BẢN
// =======================================================

// Canvas
const canvas = document.getElementById("graphCanvas");
const ctx = canvas.getContext("2d");

// TRẠNG THÁI CHÍNH CỦA ĐỒ THỊ
let graphData = {
    nodes: [],       // [{id, x, y}]
    edges: [],       // [{source, target, weight}]
    stats: {},       // {num_nodes, num_edges, density, is_connected}
    is_directed: false
};

// TRẠNG THÁI TƯƠNG TÁC
let selectedNode = null;
let draggingNode = null;
let dragOffset = { x: 0, y: 0 };

let connectingMode = false;
let connectingFromNode = null;

// Highlight cho thuật toán
let highlightedPath = [];      // shortest path (danh sách đỉnh)
let traversalOrder = [];       // BFS / DFS
let mstEdges = [];             // Prim / Kruskal
let eulerianEdges = [];        // Euler path / cycle (danh sách cạnh)
let flowEdges = [];            // Max flow (danh sách cạnh có flow > 0)
let bipartiteColors = {};      // { nodeId: 0 | 1 }

// Animation
let animationIndex = 0;
let animationInterval = null;

// Pan + Zoom
let scale = 1;
let offsetX = 0;
let offsetY = 0;
let isPanning = false;
let panStart = { x: 0, y: 0 };

// LEAFLET MAP (bản đồ thực tế)
let map = null;
let mapInitialized = false;
let mapMode = "walking";
let pointA = null;
let pointB = null;
let markerA = null;
let markerB = null;
let routeLayer = null;

// ===============================
// UI PANEL / MODAL
// ===============================

const resultPanel = document.getElementById("resultPanel");
const resultOutput = document.getElementById("resultOutput");

const modal = document.getElementById("modal");
const modalContent = document.getElementById("modalContent");

// Show panel kết quả
function showResult(html) {
    if (!resultPanel || !resultOutput) return;
    resultOutput.innerHTML = html;
    resultPanel.style.display = "flex";
}

// Ẩn panel kết quả
function closeResult() {
    if (!resultPanel) return;
    resultPanel.style.display = "none";
}

// Mở modal
function openModal(html) {
    if (!modal || !modalContent) return;
    modalContent.innerHTML = html;
    modal.style.display = "flex";
}

// Đóng modal
function closeModalGlobal() {
    if (!modal) return;
    modal.style.display = "none";
}

window.addEventListener("click", (e) => {
    if (e.target === modal) closeModalGlobal();
});

// ===============================
// SWITCH PANEL (Canvas ↔ Map)
// ===============================

function switchPanel(panel) {
    const groups = {
        draw: document.getElementById("draw-tools"),
        shortest: document.getElementById("shortest-tools"),
        traversal: document.getElementById("traversal-tools"),
        mst: document.getElementById("mst-tools"),
        euler: document.getElementById("euler-tools"),
        flow: document.getElementById("flow-tools"),
        representation: document.getElementById("representation-tools"),
        realtimeMap: document.getElementById("map-tools")
    };

    // Ẩn tất cả nhóm tools
    Object.values(groups).forEach((g) => g && (g.style.display = "none"));

    // Canvas / Map toggle
    const canvasEl = document.getElementById("graphCanvas");
    const mapEl = document.getElementById("mapContainer");

    if (panel === "realtimeMap") {
        if (canvasEl) canvasEl.style.display = "none";
        if (mapEl) mapEl.style.display = "block";
        initLeafletMap();
    } else {
        if (canvasEl) canvasEl.style.display = "block";
        if (mapEl) mapEl.style.display = "none";
    }

    if (groups[panel]) {
        groups[panel].style.display = "flex";
    }

    closeResult();
}

// ===============================
// THEME SWITCH (light/dark)
// ===============================

function toggleTheme() {
    document.body.classList.toggle("dark");
}

// ===============================
// NOTIFICATION
// ===============================

function showNotification(message, type = "success") {
    const box = document.createElement("div");

    const colors = {
        success: "#28a745",
        error: "#dc3545",
        info: "#007bff"
    };

    box.textContent = message;
    box.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 12px 20px;
        border-radius: 8px;
        background: ${colors[type] || "#007bff"};
        color: white;
        font-weight: 600;
        box-shadow: 0 3px 10px rgba(0,0,0,0.2);
        z-index: 9999;
        animation: fadeIn .25s ease;
    `;

    document.body.appendChild(box);

    setTimeout(() => {
        box.style.animation = "fadeOut .25s ease";
        setTimeout(() => box.remove(), 250);
    }, 3000);
}

// CSS animation cho notification
const styleTag = document.createElement("style");
styleTag.innerHTML = `
@keyframes fadeIn { from {opacity: 0;} to {opacity: 1;} }
@keyframes fadeOut { from {opacity: 1;} to {opacity: 0;} }
`;
document.head.appendChild(styleTag);

// ===============================
// UTILS
// ===============================

// Chuẩn hóa ID về string
function idStr(v) {
    return String(v);
}

// Chuyển tọa độ màn hình → tọa độ canvas (phục vụ pan/zoom)
function screenToCanvas(screenX, screenY) {
    return {
        x: (screenX - offsetX) / scale,
        y: (screenY - offsetY) / scale
    };
}

// Reset toàn bộ highlight (KHÔNG vẽ lại, để caller tự vẽ)
function resetHighlights() {
    highlightedPath = [];
    traversalOrder = [];
    mstEdges = [];
    eulerianEdges = [];
    flowEdges = [];
    bipartiteColors = {};
    animationIndex = 0;

    if (animationInterval) {
        clearInterval(animationInterval);
        animationInterval = null;
    }
}

// =======================================================
// PHẦN 2 — VẼ ĐỒ THỊ & LOAD GRAPH & TƯƠNG TÁC CHUỘT
// =======================================================

// Vẽ mũi tên cho cạnh có hướng
function drawArrow(ctx, fromX, fromY, toX, toY) {
    const headLength = 15;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const angle = Math.atan2(dy, dx);

    const arrowEndX = toX - Math.cos(angle) * 20;
    const arrowEndY = toY - Math.sin(angle) * 20;

    ctx.fillStyle = "#3A7AFE";
    ctx.beginPath();
    ctx.moveTo(arrowEndX, arrowEndY);
    ctx.lineTo(
        arrowEndX - headLength * Math.cos(angle - Math.PI / 6),
        arrowEndY - headLength * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
        arrowEndX - headLength * Math.cos(angle + Math.PI / 6),
        arrowEndY - headLength * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
}

// Vẽ toàn bộ đồ thị trên canvas
function drawGraph() {
    if (!canvas || !ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!graphData || !Array.isArray(graphData.nodes) || !Array.isArray(graphData.edges)) {
        console.error("graphData không hợp lệ:", graphData);
        return;
    }

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // ================== VẼ CẠNH ==================
    graphData.edges.forEach((edge) => {
        const srcId = idStr(edge.source);
        const tgtId = idStr(edge.target);

        const sourceNode = graphData.nodes.find((n) => idStr(n.id) === srcId);
        const targetNode = graphData.nodes.find((n) => idStr(n.id) === tgtId);
        if (!sourceNode || !targetNode) return;

        // 1) Cạnh thuộc đường đi ngắn nhất?
        const isInPath =
            highlightedPath.length > 1 &&
            highlightedPath.some((nid, idx) => {
                if (idx >= highlightedPath.length - 1) return false;
                const a = idStr(nid);
                const b = idStr(highlightedPath[idx + 1]);
                return a === srcId && b === tgtId;
            });

        // 2) Cạnh thuộc MST?
        const isInMST = mstEdges.some((e) => {
            const ms = idStr(e.source);
            const mt = idStr(e.target);
            return (
                (ms === srcId && mt === tgtId) ||
                (!graphData.is_directed && ms === tgtId && mt === srcId)
            );
        });

        // 3) Cạnh thuộc đường Euler đang chạy?
        const eulerIndex = eulerianEdges.findIndex((e) => {
            const es = idStr(e.source);
            const et = idStr(e.target);
            return (
                (es === srcId && et === tgtId) ||
                (!graphData.is_directed && es === tgtId && et === srcId)
            );
        });
        const isInEuler = eulerIndex >= 0 && eulerIndex < animationIndex;

        // 4) Cạnh thuộc Max-Flow?
        const flowEdge = flowEdges.find((e) => {
            const fs = idStr(e.source);
            const ft = idStr(e.target);
            return fs === srcId && ft === tgtId;
        });
        const isInFlow = !!flowEdge;

        // Style cạnh
        if (isInMST) {
            ctx.strokeStyle = "#20c997";
            ctx.lineWidth = 4;
        } else if (isInEuler) {
            ctx.strokeStyle = "#e64980";
            ctx.lineWidth = 4;
        } else if (isInFlow) {
            ctx.strokeStyle = "#fd7e14";
            ctx.lineWidth = 4;
        } else if (isInPath) {
            ctx.strokeStyle = "#ff6b6b";
            ctx.lineWidth = 4;
        } else {
            ctx.strokeStyle = "#3A7AFE";
            ctx.lineWidth = 2;
        }

        // Vẽ đường
        ctx.beginPath();
        ctx.moveTo(sourceNode.x, sourceNode.y);
        ctx.lineTo(targetNode.x, targetNode.y);
        ctx.stroke();

        // Mũi tên nếu đồ thị có hướng
        if (graphData.is_directed) {
            drawArrow(ctx, sourceNode.x, sourceNode.y, targetNode.x, targetNode.y);
        }

        // Vẽ trọng số hoặc flow
        const midX = (sourceNode.x + targetNode.x) / 2;
        const midY = (sourceNode.y + targetNode.y) / 2;

        if (isInFlow && flowEdge) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(midX - 20, midY - 10, 40, 20);

            ctx.fillStyle = "#fd7e14";
            ctx.font = "bold 11px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(`${flowEdge.flow}/${flowEdge.capacity}`, midX, midY);
        } else if (edge.weight !== undefined && edge.weight !== 1) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(midX - 20, midY - 10, 40, 20);

            ctx.fillStyle = "#28a745";
            ctx.font = "bold 11px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            const w = Number(edge.weight);
            ctx.fillText(Number.isFinite(w) ? w.toFixed(1) : edge.weight, midX, midY);
        }
    });

    // ================== VẼ ĐỈNH ==================
    graphData.nodes.forEach((node) => {
        const nid = idStr(node.id);

        const isSelected = selectedNode === nid;
        const isConnecting = !!(connectingFromNode && idStr(connectingFromNode.id) === nid);
        const isInPathNode = highlightedPath.map(idStr).includes(nid);

        const isInTraversal = traversalOrder.map(idStr).includes(nid);
        const traversalIdx = traversalOrder.map(idStr).indexOf(nid);
        const isCurrentTraversal =
            isInTraversal && traversalIdx >= 0 && traversalIdx < animationIndex;

        const partColor = bipartiteColors ? bipartiteColors[nid] : undefined;

        // Hình tròn
        ctx.beginPath();
        ctx.arc(node.x, node.y, 20, 0, Math.PI * 2);

        // Fill
        if (isConnecting) {
            ctx.fillStyle = "#ffc107";
        } else if (partColor === 0) {
            ctx.fillStyle = "#74c0fc";
        } else if (partColor === 1) {
            ctx.fillStyle = "#ffa94d";
        } else if (isCurrentTraversal) {
            ctx.fillStyle = "#51cf66";
        } else if (isInPathNode) {
            ctx.fillStyle = "#ff6b6b";
        } else if (isSelected) {
            ctx.fillStyle = "#f5576c";
        } else {
            ctx.fillStyle = "#a8dadc";
        }
        ctx.fill();

        // Viền
        if (partColor !== undefined) {
            ctx.strokeStyle = "#1971c2";
            ctx.lineWidth = 4;
        } else if (isCurrentTraversal) {
            ctx.strokeStyle = "#2f9e44";
            ctx.lineWidth = 4;
        } else if (isInPathNode) {
            ctx.strokeStyle = "#c92a2a";
            ctx.lineWidth = 4;
        } else if (isConnecting) {
            ctx.strokeStyle = "#ff6f00";
            ctx.lineWidth = 4;
        } else if (isSelected) {
            ctx.strokeStyle = "#d62828";
            ctx.lineWidth = 3;
        } else {
            ctx.strokeStyle = "#457b9d";
            ctx.lineWidth = 2;
        }
        ctx.stroke();

        // Thứ tự duyệt BFS/DFS
        if (isCurrentTraversal) {
            ctx.fillStyle = "#2f9e44";
            ctx.font = "bold 10px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(traversalIdx + 1, node.x, node.y - 30);
        }

        // Tên đỉnh
        ctx.fillStyle = "#1d3557";
        ctx.font = "bold 14px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(nid, node.x, node.y);
    });

    ctx.restore();

    // Overlay hướng dẫn nối cạnh
    if (connectingMode && connectingFromNode) {
        ctx.fillStyle = "rgba(0,0,0,0.7)";
        ctx.fillRect(10, 10, 380, 30);
        ctx.fillStyle = "#ffc107";
        ctx.font = "bold 13px Arial";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(
            `Shift + Click đỉnh khác để nối cạnh với ${idStr(connectingFromNode.id)}`,
            18,
            25
        );
    }

    // Overlay zoom
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(canvas.width - 145, canvas.height - 35, 135, 25);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px Arial";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`Zoom: ${(scale * 100).toFixed(0)}%`, canvas.width - 135, canvas.height - 22);
}

// ======================================
// LOAD ĐỒ THỊ TỪ BACKEND (API /get_graph)
// ======================================

async function loadGraph() {
    try {
        const response = await fetch("/api/get_graph");
        const data = await response.json();

        const nodes = (data.nodes || []).map((n) => ({
            id: idStr(n.id),
            x: Number(n.x),
            y: Number(n.y)
        }));

        const edges = (data.edges || []).map((e) => ({
            source: idStr(e.source),
            target: idStr(e.target),
            weight: e.weight !== undefined ? Number(e.weight) : 1
        }));

        graphData = {
            nodes,
            edges,
            stats: data.stats || {},
            is_directed: !!data.is_directed
        };

        // Đồng bộ checkbox "đồ thị có hướng"
        const checkbox = document.getElementById("directedCheckbox");
        if (checkbox) {
            checkbox.checked = graphData.is_directed;
        }

        updateStats(graphData.stats);
        drawGraph();
    } catch (err) {
        console.error("Lỗi loadGraph:", err);
        showNotification("❌ Không thể tải đồ thị từ server", "error");
    }
}

// Chuyển vô hướng ↔ có hướng
async function toggleDirected() {
    const checkbox = document.getElementById("directedCheckbox");
    if (!checkbox) return;

    const newState = checkbox.checked;

    try {
        const response = await fetch("/api/toggle_directed", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_directed: newState })
        });

        const result = await response.json();

        if (result.success) {
            resetHighlights();
            await loadGraph();
            showNotification("✅ " + result.message, "success");
        } else {
            checkbox.checked = !newState;
            showNotification("❌ " + (result.message || "Không thể chuyển loại đồ thị"), "error");
        }
    } catch (err) {
        console.error("Lỗi toggle_directed:", err);
        checkbox.checked = !newState;
        showNotification("❌ Có lỗi khi chuyển loại đồ thị", "error");
    }
}

// ======================================
// TƯƠNG TÁC CHUỘT TRÊN CANVAS
// ======================================

// Tạo đỉnh tại vị trí bất kỳ (Ctrl + click)
async function createNodeAtPosition(x, y) {
    const nodeId = prompt("Nhập tên đỉnh mới:");
    if (!nodeId || nodeId.trim() === "") return;

    try {
        const response = await fetch("/api/add_node", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node_id: nodeId.trim(), x, y })
        });
        const result = await response.json();

        if (result.success) {
            await loadGraph();
            showNotification(`✅ Đã thêm đỉnh ${nodeId.trim()}`, "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể thêm đỉnh"), "error");
        }
    } catch (err) {
        console.error("Lỗi createNodeAtPosition:", err);
        showNotification("❌ Có lỗi khi thêm đỉnh", "error");
    }
}

// Nối cạnh giữa 2 đỉnh
async function connectNodes(node1, node2) {
    const weightStr = prompt(`Nhập trọng số cho cạnh ${node1} - ${node2}:`, "1");
    if (weightStr === null) return;

    const w = parseFloat(weightStr);
    const weight = Number.isFinite(w) ? w : 1;

    try {
        const response = await fetch("/api/add_edge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node1: idStr(node1), node2: idStr(node2), weight })
        });
        const result = await response.json();

        if (result.success) {
            await loadGraph();
            showNotification(`✅ Đã nối cạnh ${node1} - ${node2} (w=${weight})`, "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể thêm cạnh"), "error");
        }
    } catch (err) {
        console.error("Lỗi connectNodes:", err);
        showNotification("❌ Có lỗi khi thêm cạnh", "error");
    }
}

// Cập nhật vị trí đỉnh lên server
async function updateNodePosition(nodeId, x, y) {
    try {
        await fetch("/api/update_position", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node_id: idStr(nodeId), x, y })
        });
    } catch (err) {
        console.error("Lỗi updateNodePosition:", err);
    }
}

// MOUSE DOWN
canvas.addEventListener("mousedown", (e) => {
    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const { x, y } = screenToCanvas(screenX, screenY);

    // Pan: right / middle / Alt + left
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.altKey)) {
        isPanning = true;
        panStart = { x: screenX - offsetX, y: screenY - offsetY };
        canvas.style.cursor = "grabbing";
        e.preventDefault();
        return;
    }

    // Tìm đỉnh bị click
    let clickedNode = null;
    for (const node of graphData.nodes) {
        const dx = x - node.x;
        const dy = y - node.y;
        if (Math.sqrt(dx * dx + dy * dy) <= 20) {
            clickedNode = node;
            break;
        }
    }

    if (clickedNode) {
        // Shift + click => nối cạnh
        if (e.shiftKey) {
            if (!connectingFromNode) {
                connectingFromNode = clickedNode;
                connectingMode = true;
                selectedNode = idStr(clickedNode.id);
                showNotification(
                    `Đang nối từ đỉnh ${idStr(clickedNode.id)}. Shift + click đỉnh khác để nối.`,
                    "info"
                );
                drawGraph();
            } else if (idStr(connectingFromNode.id) !== idStr(clickedNode.id)) {
                connectNodes(idStr(connectingFromNode.id), idStr(clickedNode.id));
                connectingFromNode = null;
                connectingMode = false;
            }
            return;
        } else {
            // Kéo đỉnh
            connectingFromNode = null;
            connectingMode = false;
            selectedNode = idStr(clickedNode.id);
            draggingNode = clickedNode;
            dragOffset = { x: x - clickedNode.x, y: y - clickedNode.y };
            drawGraph();
            return;
        }
    } else {
        // Click vùng trống
        if (e.ctrlKey) {
            createNodeAtPosition(x, y);
        } else {
            selectedNode = null;
            connectingFromNode = null;
            connectingMode = false;
            drawGraph();
        }
    }
});

// MOUSE MOVE
canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    if (isPanning) {
        offsetX = screenX - panStart.x;
        offsetY = screenY - panStart.y;
        drawGraph();
        return;
    }

    if (draggingNode) {
        const { x, y } = screenToCanvas(screenX, screenY);
        const newX = x - dragOffset.x;
        const newY = y - dragOffset.y;

        draggingNode.x = Math.max(20, Math.min(canvas.width / scale - 20, newX));
        draggingNode.y = Math.max(20, Math.min(canvas.height / scale - 20, newY));

        drawGraph();
    }
});

// MOUSE UP
canvas.addEventListener("mouseup", () => {
    if (isPanning) {
        isPanning = false;
        canvas.style.cursor = "crosshair";
    }

    if (draggingNode) {
        updateNodePosition(draggingNode.id, draggingNode.x, draggingNode.y);
        draggingNode = null;
    }
});

// Rời khỏi canvas
canvas.addEventListener("mouseleave", () => {
    if (isPanning) {
        isPanning = false;
        canvas.style.cursor = "crosshair";
    }

    if (draggingNode) {
        updateNodePosition(draggingNode.id, draggingNode.x, draggingNode.y);
        draggingNode = null;
    }
});

// Zoom bằng con lăn
canvas.addEventListener(
    "wheel",
    (e) => {
        e.preventDefault();

        const rect = canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const worldBefore = screenToCanvas(mouseX, mouseY);
        const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
        const newScale = scale * zoomFactor;

        if (newScale < 0.2 || newScale > 5) return;

        scale = newScale;
        const worldAfter = screenToCanvas(mouseX, mouseY);

        offsetX += (worldAfter.x - worldBefore.x) * scale;
        offsetY += (worldAfter.y - worldBefore.y) * scale;

        drawGraph();
    },
    { passive: false }
);

// Vô hiệu hóa menu chuột phải trên canvas
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

// Tự resize canvas theo kích thước hiển thị
function resizeCanvasToDisplaySize() {
    const rect = canvas.getBoundingClientRect();
    const displayWidth = rect.width;
    const displayHeight = rect.height;

    if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
        canvas.width = displayWidth;
        canvas.height = displayHeight;
        drawGraph();
    }
}

window.addEventListener("resize", resizeCanvasToDisplaySize);

// =======================================================
// PHẦN 3 — CRUD ĐỒ THỊ, LAYOUT, THÊM/XÓA ĐỈNH/CẠNH,
//           LƯU JSON & TẢI JSON (IMPORT/EXPORT)
// =======================================================

// ----------------------------
// CLEAR ALL ĐỒ THỊ
// ----------------------------
async function clearAll() {
    if (
        !confirm(
            "⚠️ Bạn có chắc muốn xóa toàn bộ đồ thị? Hành động này không thể hoàn tác!"
        )
    ) {
        return;
    }

    try {
        const resp = await fetch("/api/clear_all", { method: "POST" });
        const data = await resp.json();

        if (data.success) {
            resetHighlights();

            selectedNode = null;
            draggingNode = null;
            connectingMode = false;
            connectingFromNode = null;

            await loadGraph();
            closeResult();
            showNotification("✅ Đã xóa toàn bộ đồ thị!", "success");
        } else {
            showNotification("❌ " + (data.message || "Không thể xóa đồ thị"), "error");
        }
    } catch (err) {
        console.error("clearAll error:", err);
        showNotification("❌ Lỗi khi xóa toàn bộ đồ thị", "error");
    }
}

// ----------------------------
// ÁP DỤNG SPRING LAYOUT
// ----------------------------
async function applySpringLayout() {
    try {
        const resp = await fetch("/api/spring_layout", { method: "POST" });
        const data = await resp.json();

        if (data.success) {
            await loadGraph();
            showNotification("✅ Đã áp dụng bố cục Spring Layout!", "success");
        } else {
            showNotification("❌ Không thể áp dụng Spring Layout", "error");
        }
    } catch (err) {
        console.error("spring_layout error:", err);
        showNotification("❌ Lỗi khi áp dụng Spring Layout", "error");
    }
}

// ----------------------------
// ÁP DỤNG CIRCULAR LAYOUT
// ----------------------------
async function applyCircularLayout() {
    try {
        const resp = await fetch("/api/circular_layout", { method: "POST" });
        const data = await resp.json();

        if (data.success) {
            await loadGraph();
            showNotification("✅ Đã áp dụng Circular Layout!", "success");
        } else {
            showNotification("❌ Không thể áp dụng Circular Layout", "error");
        }
    } catch (err) {
        console.error("circular_layout error:", err);
        showNotification("❌ Lỗi khi áp dụng Circular Layout", "error");
    }
}

// =======================================================
// DIALOG – THÊM / XÓA ĐỈNH / CẠNH
// =======================================================

// ----------------------------
// THÊM ĐỈNH
// ----------------------------
function addNodeDialog() {
    openModal(`
        <h2>➕ Thêm đỉnh mới</h2>
        <input id="dlgNodeId" placeholder="Tên đỉnh">
        <div class="dlg-btn-row">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitAddNode()">Thêm</button>
        </div>
    `);
}

async function submitAddNode() {
    const input = document.getElementById("dlgNodeId");
    const nodeId = input.value.trim();

    if (!nodeId) {
        showNotification("⚠️ Vui lòng nhập tên đỉnh", "error");
        return;
    }

    const x = canvas.width / 2 + (Math.random() * 200 - 100);
    const y = canvas.height / 2 + (Math.random() * 200 - 100);

    try {
        const resp = await fetch("/api/add_node", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node_id: idStr(nodeId), x, y })
        });
        const data = await resp.json();

        if (data.success) {
            closeModalGlobal();
            await loadGraph();
            showNotification(`✅ Đã thêm đỉnh ${nodeId}`, "success");
        } else {
            showNotification("❌ " + data.message, "error");
        }
    } catch (err) {
        console.error("addNode error:", err);
        showNotification("❌ Lỗi khi thêm đỉnh", "error");
    }
}

// ----------------------------
// THÊM CẠNH
// ----------------------------
function addEdgeDialog() {
    openModal(`
        <h2>🔗 Thêm cạnh mới</h2>
        <input id="dlgEdgeN1" placeholder="Đỉnh 1">
        <input id="dlgEdgeN2" placeholder="Đỉnh 2">
        <input id="dlgEdgeW" type="number" step="0.1" value="1" placeholder="Trọng số">
        <div class="dlg-btn-row">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitAddEdge()">Thêm</button>
        </div>
    `);
}

async function submitAddEdge() {
    const n1 = document.getElementById("dlgEdgeN1").value.trim();
    const n2 = document.getElementById("dlgEdgeN2").value.trim();
    const w = parseFloat(document.getElementById("dlgEdgeW").value);

    if (!n1 || !n2) {
        showNotification("⚠️ Vui lòng nhập đủ hai đỉnh", "error");
        return;
    }

    const weight = Number.isFinite(w) ? w : 1;

    try {
        const resp = await fetch("/api/add_edge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node1: idStr(n1), node2: idStr(n2), weight })
        });

        const data = await resp.json();

        if (data.success) {
            closeModalGlobal();
            await loadGraph();
            showNotification(`✅ Đã thêm cạnh ${n1} - ${n2}`, "success");
        } else {
            showNotification("❌ " + data.message, "error");
        }
    } catch (err) {
        console.error("addEdge error:", err);
        showNotification("❌ Lỗi khi thêm cạnh", "error");
    }
}

// ----------------------------
// XÓA ĐỈNH
// ----------------------------
function removeNodeDialog() {
    openModal(`
        <h2>🗑 Xóa đỉnh</h2>
        <input id="dlgRemoveNode" placeholder="Tên đỉnh cần xóa">
        <div class="dlg-btn-row">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitRemoveNode()">Xóa</button>
        </div>
    `);
}

async function submitRemoveNode() {
    const nodeId = document.getElementById("dlgRemoveNode").value.trim();
    if (!nodeId) {
        showNotification("⚠️ Vui lòng nhập đỉnh cần xóa", "error");
        return;
    }

    if (!confirm(`Bạn có chắc muốn xóa đỉnh ${nodeId}?`)) return;

    try {
        const resp = await fetch("/api/remove_node", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node_id: idStr(nodeId) })
        });

        const data = await resp.json();

        if (data.success) {
            closeModalGlobal();
            await loadGraph();
            showNotification(`✅ ${data.message}`, "success");
        } else {
            showNotification("❌ " + data.message, "error");
        }
    } catch (err) {
        console.error("removeNode error:", err);
        showNotification("❌ Lỗi khi xóa đỉnh", "error");
    }
}

// ----------------------------
// XÓA CẠNH
// ----------------------------
function removeEdgeDialog() {
    openModal(`
        <h2>✂ Xóa cạnh</h2>
        <input id="dlgRemoveE1" placeholder="Đỉnh 1">
        <input id="dlgRemoveE2" placeholder="Đỉnh 2">
        <div class="dlg-btn-row">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitRemoveEdge()">Xóa</button>
        </div>
    `);
}

async function submitRemoveEdge() {
    const n1 = document.getElementById("dlgRemoveE1").value.trim();
    const n2 = document.getElementById("dlgRemoveE2").value.trim();

    if (!n1 || !n2) {
        showNotification("⚠️ Vui lòng nhập đủ hai đỉnh", "error");
        return;
    }

    if (!confirm(`Bạn có chắc muốn xóa cạnh ${n1} - ${n2}?`)) return;

    try {
        const resp = await fetch("/api/remove_edge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node1: idStr(n1), node2: idStr(n2) })
        });

        const data = await resp.json();

        if (data.success) {
            closeModalGlobal();
            await loadGraph();
            showNotification(`✅ ${data.message}`, "success");
        } else {
            showNotification("❌ " + data.message, "error");
        }
    } catch (err) {
        console.error("removeEdge error:", err);
        showNotification("❌ Lỗi khi xóa cạnh", "error");
    }
}

// =======================================================
// LƯU & TẢI JSON (IMPORT / EXPORT)
// =======================================================

// Input file ẩn để upload JSON
const hiddenFileInput = document.createElement("input");
hiddenFileInput.type = "file";
hiddenFileInput.accept = ".json";
hiddenFileInput.style.display = "none";
document.body.appendChild(hiddenFileInput);
hiddenFileInput.addEventListener("change", handleFileUpload);

// ----------------------------
// SAVE — EXPORT JSON
// ----------------------------
function saveGraphDialog() {
    const defaultName = `graph_${Date.now()}`;

    openModal(`
        <h2>💾 Lưu đồ thị ra file</h2>
        <input id="saveFilename" value="${defaultName}">
        <div class="dlg-btn-row">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitSaveGraph()">Tải xuống</button>
        </div>
    `);
}

async function submitSaveGraph() {
    let filename = document.getElementById("saveFilename").value.trim();
    if (!filename) {
        showNotification("⚠️ Vui lòng nhập tên file", "error");
        return;
    }
    if (!filename.endsWith(".json")) filename += ".json";

    try {
        const resp = await fetch("/api/export_graph");
        const data = await resp.json();

        if (data.success && data.data) {
            const blob = new Blob([JSON.stringify(data.data, null, 2)], {
                type: "application/json"
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            a.click();

            URL.revokeObjectURL(url);
            closeModalGlobal();
            showNotification("✅ Đã lưu đồ thị!", "success");
        } else {
            showNotification("❌ Không thể export đồ thị", "error");
        }
    } catch (err) {
        console.error("export_graph error:", err);
        showNotification("❌ Lỗi khi export JSON", "error");
    }
}

// ----------------------------
// LOAD — IMPORT JSON
// ----------------------------
function loadGraphDialog() {
    hiddenFileInput.value = "";
    hiddenFileInput.click();
}

async function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (!file.name.endsWith(".json")) {
        showNotification("⚠️ Vui lòng chọn file JSON!", "error");
        return;
    }

    try {
        const text = await file.text();
        const imported = JSON.parse(text);

        const resp = await fetch("/api/import_graph", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(imported)
        });

        const data = await resp.json();

        if (data.success) {
            await loadGraph();
            showNotification("✅ Đã tải đồ thị từ file JSON", "success");
        } else {
            showNotification("❌ Import thất bại", "error");
        }
    } catch (err) {
        console.error("import_graph error:", err);
        showNotification("❌ File JSON không hợp lệ", "error");
    }
}

// =======================================
// PHẦN 4 — TẤT CẢ THUẬT TOÁN CHÍNH
// (Shortest Path, BFS, DFS, Bipartite,
//  Prim, Kruskal, Euler, Max Flow)
// =======================================

// =====================================================
// 1) SHORTEST PATH – Dijkstra
// =====================================================
async function findShortestPath() {
    const source = document.getElementById("inpShortestFrom").value.trim();
    const target = document.getElementById("inpShortestTo").value.trim();

    if (!source || !target) {
        showNotification("⚠️ Vui lòng nhập đỉnh bắt đầu và kết thúc", "error");
        return;
    }

    resetHighlights();

    try {
        const resp = await fetch("/api/shortest_path", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                source: idStr(source),
                target: idStr(target)
            })
        });

        const result = await resp.json();

        if (result.success) {
            highlightedPath = (result.path || []).map(idStr);

            drawGraph();

            showResult(`
                <h2>🔍 Đường đi ngắn nhất</h2>
                <p><b>Từ:</b> ${idStr(source)}</p>
                <p><b>Đến:</b> ${idStr(target)}</p>
                <p><b>Chiều dài:</b> ${result.distance}</p>
                <p><b>Đường đi:</b> ${result.path.join(" → ")}</p>
            `);

            showNotification("✅ Đã tìm được đường đi ngắn nhất!", "success");
        } else {
            showResult(`
                <h2>❌ Không tìm thấy đường đi</h2>
                <p>${result.message || "Không tồn tại đường đi giữa hai đỉnh"}</p>
            `);
            showNotification(result.message || "Không có đường đi", "error");
        }
    } catch (err) {
        console.error("shortest_path error:", err);
        showNotification("❌ Lỗi khi tìm đường đi ngắn nhất", "error");
    }
}

// =====================================================
// 2) BFS – Duyệt theo chiều rộng + Animation
// =====================================================
async function runBFS() {
    const start = document.getElementById("inpTraversalStart").value.trim();
    if (!start) {
        showNotification("⚠️ Vui lòng nhập đỉnh bắt đầu BFS", "error");
        return;
    }

    resetHighlights();

    try {
        const resp = await fetch("/api/bfs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ start_node: idStr(start) })
        });

        const result = await resp.json();

        if (result.success) {
            traversalOrder = (result.order || []).map(idStr);
            animationIndex = 0;

            if (animationInterval) {
                clearInterval(animationInterval);
                animationInterval = null;
            }

            animationInterval = setInterval(() => {
                animationIndex++;
                drawGraph();
                if (animationIndex >= traversalOrder.length) {
                    clearInterval(animationInterval);
                    animationInterval = null;
                }
            }, 500);

            showResult(`
                <h2>🔵 BFS – Duyệt theo chiều rộng</h2>
                <p><b>Bắt đầu:</b> ${idStr(start)}</p>
                <p><b>Thứ tự duyệt:</b> ${traversalOrder.join(" → ")}</p>
            `);

            showNotification("✅ BFS đang chạy với animation", "success");
        } else {
            showNotification(result.message || "Không thể chạy BFS", "error");
        }
    } catch (err) {
        console.error("BFS error:", err);
        showNotification("❌ Lỗi khi chạy BFS", "error");
    }
}

// =====================================================
// 3) DFS – Duyệt theo chiều sâu + Animation
// =====================================================
async function runDFS() {
    const start = document.getElementById("inpTraversalStart").value.trim();
    if (!start) {
        showNotification("⚠️ Vui lòng nhập đỉnh bắt đầu DFS", "error");
        return;
    }

    resetHighlights();

    try {
        const resp = await fetch("/api/dfs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ start_node: idStr(start) })
        });

        const result = await resp.json();

        if (result.success) {
            traversalOrder = (result.order || []).map(idStr);
            animationIndex = 0;

            if (animationInterval) {
                clearInterval(animationInterval);
                animationInterval = null;
            }

            animationInterval = setInterval(() => {
                animationIndex++;
                drawGraph();
                if (animationIndex >= traversalOrder.length) {
                    clearInterval(animationInterval);
                    animationInterval = null;
                }
            }, 500);

            showResult(`
                <h2>🟢 DFS – Duyệt theo chiều sâu</h2>
                <p><b>Bắt đầu:</b> ${idStr(start)}</p>
                <p><b>Thứ tự duyệt:</b> ${traversalOrder.join(" → ")}</p>
            `);

            showNotification("✅ DFS đang chạy với animation", "success");
        } else {
            showNotification(result.message || "Không thể chạy DFS", "error");
        }
    } catch (err) {
        console.error("DFS error:", err);
        showNotification("❌ Lỗi khi chạy DFS", "error");
    }
}

// =====================================================
// 4) KIỂM TRA ĐỒ THỊ 2 PHÍA – Bipartite
// =====================================================
async function checkBipartite() {
    resetHighlights();

    try {
        const resp = await fetch("/api/check_bipartite");
        const result = await resp.json();

        if (!result.success) {
            showNotification(result.message || "Không thể kiểm tra Bipartite", "error");
            return;
        }

        if (result.is_bipartite) {
            bipartiteColors = {};
            const colorDict = result.color_dict || {};

            const part1 = [];
            const part2 = [];

            Object.keys(colorDict).forEach((key) => {
                const nodeId = idStr(key);
                const c = colorDict[key];
                bipartiteColors[nodeId] = c;

                if (c === 0) part1.push(nodeId);
                else part2.push(nodeId);
            });

            drawGraph();

            showResult(`
                <h2>🎨 Đồ thị 2 phía (Bipartite)</h2>
                <p><b>Tập 1 (màu 1):</b> ${part1.join(", ") || "∅"}</p>
                <p><b>Tập 2 (màu 2):</b> ${part2.join(", ") || "∅"}</p>
            `);

            showNotification("✅ Đây là đồ thị 2 phía", "success");
        } else {
            showResult(`
                <h2>❌ Không phải đồ thị 2 phía</h2>
                <p>${result.message || ""}</p>
            `);
            showNotification("❌ Không phải Bipartite", "error");
        }
    } catch (err) {
        console.error("Bipartite error:", err);
        showNotification("❌ Lỗi khi kiểm tra đồ thị 2 phía", "error");
    }
}

// =====================================================
// 5) PRIM – Minimum Spanning Tree
// =====================================================
async function runPrim() {
    resetHighlights();

    try {
        const resp = await fetch("/api/prim_mst");
        const result = await resp.json();

        if (result.success) {
            mstEdges = (result.edges || []).map((e) => ({
                source: idStr(e.source),
                target: idStr(e.target),
                weight: e.weight
            }));

            drawGraph();

            showResult(`
                <h2>🌲 Cây khung nhỏ nhất – Prim</h2>
                <p><b>Các cạnh trong MST:</b></p>
                <pre>${JSON.stringify(mstEdges, null, 2)}</pre>
                <p><b>Tổng trọng số:</b> ${result.total_weight}</p>
            `);

            showNotification("✅ Đã tìm MST bằng Prim", "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể chạy Prim"), "error");
        }
    } catch (err) {
        console.error("Prim error:", err);
        showNotification("❌ Lỗi khi chạy Prim", "error");
    }
}

// =====================================================
// 6) KRUSKAL – Minimum Spanning Tree
// =====================================================
async function runKruskal() {
    resetHighlights();

    try {
        const resp = await fetch("/api/kruskal_mst");
        const result = await resp.json();

        if (result.success) {
            mstEdges = (result.edges || []).map((e) => ({
                source: idStr(e.source),
                target: idStr(e.target),
                weight: e.weight
            }));

            drawGraph();

            showResult(`
                <h2>🌳 Cây khung nhỏ nhất – Kruskal</h2>
                <p><b>Các cạnh trong MST:</b></p>
                <pre>${JSON.stringify(mstEdges, null, 2)}</pre>
                <p><b>Tổng trọng số:</b> ${result.total_weight}</p>
            `);

            showNotification("✅ Đã tìm MST bằng Kruskal", "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể chạy Kruskal"), "error");
        }
    } catch (err) {
        console.error("Kruskal error:", err);
        showNotification("❌ Lỗi khi chạy Kruskal", "error");
    }
}

// =====================================================
// 7) FLEURY – Euler Path
// =====================================================
async function runFleury() {
    resetHighlights();

    try {
        const resp = await fetch("/api/eulerian_path");
        const result = await resp.json();

        if (result.success) {
            eulerianEdges = (result.edges || []).map((e) => ({
                source: idStr(e.source),
                target: idStr(e.target)
            }));

            animationIndex = 0;

            if (animationInterval) {
                clearInterval(animationInterval);
                animationInterval = null;
            }

            animationInterval = setInterval(() => {
                animationIndex++;
                drawGraph();
                if (animationIndex >= eulerianEdges.length) {
                    clearInterval(animationInterval);
                    animationInterval = null;
                }
            }, 600);

            showResult(`
                <h2>🔄 Đường đi Euler – Fleury</h2>
                <p><b>Số cạnh trong đường đi:</b> ${eulerianEdges.length}</p>
                <pre>${JSON.stringify(eulerianEdges, null, 2)}</pre>
            `);

            showNotification("✅ Đã tìm đường đi Euler", "success");
        } else {
            showNotification("❌ " + (result.message || "Không có đường đi Euler"), "error");
        }
    } catch (err) {
        console.error("Fleury error:", err);
        showNotification("❌ Lỗi khi chạy Fleury", "error");
    }
}

// =====================================================
// 8) HIERHOLZER – Euler Cycle
// =====================================================
async function runHierholzer() {
    resetHighlights();

    try {
        const resp = await fetch("/api/hierholzer");
        const result = await resp.json();

        if (result.success) {
            eulerianEdges = (result.edges || []).map((e) => ({
                source: idStr(e.source),
                target: idStr(e.target)
            }));

            animationIndex = 0;

            if (animationInterval) {
                clearInterval(animationInterval);
                animationInterval = null;
            }

            animationInterval = setInterval(() => {
                animationIndex++;
                drawGraph();
                if (animationIndex >= eulerianEdges.length) {
                    clearInterval(animationInterval);
                    animationInterval = null;
                }
            }, 600);

            showResult(`
                <h2>🔁 Chu trình Euler – Hierholzer</h2>
                <p><b>Số cạnh trong chu trình:</b> ${eulerianEdges.length}</p>
                <pre>${JSON.stringify(eulerianEdges, null, 2)}</pre>
            `);

            showNotification("✅ Đã tìm chu trình Euler", "success");
        } else {
            showNotification("❌ " + (result.message || "Không có chu trình Euler"), "error");
        }
    } catch (err) {
        console.error("Hierholzer error:", err);
        showNotification("❌ Lỗi khi chạy Hierholzer", "error");
    }
}

// =====================================================
// 9) FORD–FULKERSON – Maximum Flow
// =====================================================
async function runMaxFlow() {
    const s = document.getElementById("inpFlowSource").value.trim();
    const t = document.getElementById("inpFlowSink").value.trim();

    if (!s || !t) {
        showNotification("⚠️ Vui lòng nhập đỉnh nguồn (s) và đỉnh đích (t)", "error");
        return;
    }

    resetHighlights();

    try {
        const resp = await fetch("/api/ford_fulkerson", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                source: idStr(s),
                sink: idStr(t)
            })
        });

        const result = await resp.json();

        if (result.success) {
            flowEdges = (result.flow_edges || []).map((e) => ({
                source: idStr(e.source),
                target: idStr(e.target),
                flow: e.flow,
                capacity: e.capacity
            }));

            drawGraph();

            showResult(`
                <h2>💧 Luồng cực đại – Ford–Fulkerson</h2>
                <p><b>Đỉnh nguồn (s):</b> ${idStr(s)}</p>
                <p><b>Đỉnh đích (t):</b> ${idStr(t)}</p>
                <p><b>Giá trị Max Flow:</b> ${result.max_flow}</p>
                <h3>Các cạnh có luồng > 0</h3>
                <pre>${JSON.stringify(flowEdges, null, 2)}</pre>
            `);

            showNotification("✅ Đã tính luồng cực đại", "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể tính luồng cực đại"), "error");
        }
    } catch (err) {
        console.error("MaxFlow error:", err);
        showNotification("❌ Lỗi khi chạy Ford–Fulkerson", "error");
    }
}

// =======================================
// PHẦN 5 — BIỂU DIỄN ĐỒ THỊ & THỐNG KÊ
// =======================================

// UPDATE STATISTICS
function updateStats(stats) {
    const s = stats || {};
    const n = typeof s.num_nodes === "number" ? s.num_nodes : 0;
    const m = typeof s.num_edges === "number" ? s.num_edges : 0;
    const d =
        typeof s.density === "number"
            ? s.density
            : n > 1
            ? m / (n * (n - 1))
            : 0;
    const connected =
        typeof s.is_connected === "boolean" ? s.is_connected : false;

    const elNodes = document.getElementById("statNodes");
    const elEdges = document.getElementById("statEdges");
    const elDensity = document.getElementById("statDensity");
    const elConnected = document.getElementById("statConnected");

    if (elNodes) elNodes.innerText = n;
    if (elEdges) elEdges.innerText = m;
    if (elDensity) elDensity.innerText = d.toFixed(3);
    if (elConnected) elConnected.innerText = connected ? "Có" : "Không";
}

// BIỂU DIỄN: MA TRẬN KỀ + DANH SÁCH KỀ + EDGE LIST
async function showRepresentations() {
    resetHighlights();

    try {
        const resp = await fetch("/api/get_representations");
        const result = await resp.json();

        if (!result.success) {
            showNotification("Không thể lấy biểu diễn đồ thị", "error");
            return;
        }

        const nodes = result.nodes.map(idStr);

        // Ma trận kề
        let matrixHTML = "<table class='matrix-table'><tr><th></th>";
        nodes.forEach((n) => {
            matrixHTML += `<th>${n}</th>`;
        });
        matrixHTML += "</tr>";

        const M = result.adjacency_matrix;

        for (let i = 0; i < nodes.length; i++) {
            matrixHTML += `<tr><th>${nodes[i]}</th>`;
            for (let j = 0; j < nodes.length; j++) {
                matrixHTML += `<td>${M[i][j]}</td>`;
            }
            matrixHTML += "</tr>";
        }
        matrixHTML += "</table>";

        // Danh sách kề
        let adjHTML = "<pre>";
        for (const u of nodes) {
            adjHTML += `${u}: `;
            const neighbors = result.adjacency_list[u] || [];
            const list = neighbors
                .map((e) => `${e.node}(${e.weight})`)
                .join(", ");
            adjHTML += list + "\n";
        }
        adjHTML += "</pre>";

        // Danh sách cạnh
        let edgeHTML = "<pre>";
        result.edge_list.forEach((e) => {
            edgeHTML += `${idStr(e.source)} → ${idStr(e.target)} (w=${e.weight})\n`;
        });
        edgeHTML += "</pre>";

        showResult(`
            <h2>📊 Biểu Diễn Đồ Thị</h2>
            <h3>1) Ma trận kề</h3>
            ${matrixHTML}
            <h3>2) Danh sách kề</h3>
            ${adjHTML}
            <h3>3) Danh sách cạnh</h3>
            ${edgeHTML}
        `);

        showNotification("📊 Đã hiển thị biểu diễn đồ thị", "success");
    } catch (err) {
        console.error("REPRESENT ERROR:", err);
        showNotification("❌ Không thể lấy biểu diễn đồ thị", "error");
    }
}

// =======================================
// PHẦN 6 — LEAFLET MAP (BẢN ĐỒ THỰC TẾ)
// =======================================

function initLeafletMap() {
    if (mapInitialized) return;

    const mapEl = document.getElementById("mapContainer");
    if (!mapEl) return;

    try {
        // Tâm mặc định: TP.HCM
        map = L.map("mapContainer").setView([10.776, 106.700], 13);

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: "© OpenStreetMap contributors"
        }).addTo(map);

        mapInitialized = true;
    } catch (err) {
        console.error("LEAFLET INIT ERROR:", err);
        showNotification("❌ Không thể khởi tạo bản đồ Leaflet", "error");
    }
}

// =======================================
// PHẦN 7 — KHỞI TẠO BAN ĐẦU
// =======================================

window.addEventListener("load", async () => {
    resizeCanvasToDisplaySize();
    await loadGraph();
    drawGraph();
});
