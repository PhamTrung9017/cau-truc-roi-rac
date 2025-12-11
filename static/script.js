// ===============================
//   PHẦN 1 — BIẾN TOÀN CỤC
// ===============================

const canvas = document.getElementById('graphCanvas');
const ctx = canvas.getContext('2d');

// LƯU TRẠNG THÁI ĐỒ THỊ
let graphData = {
    nodes: [],
    edges: [],
    stats: {},
    is_directed: false
};

// TRẠNG THÁI TƯƠNG TÁC
let selectedNode = null;
let draggingNode = null;
let dragOffset = { x: 0, y: 0 };
let connectingMode = false;
let connectingFromNode = null;

let highlightedPath = [];
let traversalOrder = [];
let animationIndex = 0;
let animationInterval = null;

let bipartiteColors = {};
let mstEdges = [];
let eulerianEdges = [];
let flowEdges = [];

// ZOOM & PAN
let scale = 1;
let offsetX = 0;
let offsetY = 0;
let isPanning = false;
let panStart = { x: 0, y: 0 };

// ===============================
//   BIẾN TOÀN CỤC CHO LEAFLET MAP
// ===============================
let map = null;
let mapInitialized = false;
let mapMode = "walking";   // "walking" hoặc "motorbike"

let pointA = null;
let pointB = null;
let markerA = null;
let markerB = null;
let routeLayer = null;



// ===============================
//   UI GRAPHX MỚI
// ===============================

// Panel kết quả dưới cùng
const resultPanel = document.getElementById("resultPanel");
const resultOutput = document.getElementById("resultOutput");

// Modal toàn cục
const modal = document.getElementById("modal");
const modalContent = document.getElementById("modalContent");

// ===============================
//   CÁC HÀM UI MỚI
// ===============================

// Hiển thị panel kết quả thuật toán
function showResult(html) {
    resultOutput.innerHTML = html;
    resultPanel.style.display = "flex";
}

// Đóng panel kết quả
function closeResult() {
    resultPanel.style.display = "none";
}

// Mở modal giao diện mới
function openModal(html) {
    modalContent.innerHTML = html;
    modal.style.display = "flex";
}

// Đóng modal
function closeModalGlobal() {
    modal.style.display = "none";
}

// Click nền => đóng modal
window.addEventListener("click", function (e) {
    if (e.target === modal) closeModalGlobal();
});

// Chuyển tab toolbar + chuyển giữa Canvas và Bản đồ thực tế
function switchPanel(panel) {
    const groups = {
        draw: document.getElementById("draw-tools"),
        shortest: document.getElementById("shortest-tools"),
        traversal: document.getElementById("traversal-tools"),
        mst: document.getElementById("mst-tools"),
        euler: document.getElementById("euler-tools"),
        flow: document.getElementById("flow-tools"),
        representation: document.getElementById("representation-tools"),
        realtimeMap: document.getElementById("map-tools"),
    };

    Object.values(groups).forEach(g => {
        if (g) g.style.display = "none";
    });

    // Ẩn/hiện canvas vs map
    const canvasEl = document.getElementById("graphCanvas");
    const mapEl = document.getElementById("mapContainer");

    if (panel === "realtimeMap") {
        if (canvasEl) canvasEl.style.display = "none";
        if (mapEl) {
            mapEl.style.display = "block";
            initLeafletMap();
        }
    } else {
        if (canvasEl) canvasEl.style.display = "block";
        if (mapEl) mapEl.style.display = "none";
    }

    if (groups[panel]) groups[panel].style.display = "flex";

    closeResult();
}


// Theme sáng/tối
function toggleTheme() {
    document.body.classList.toggle("dark");
}

// Thông báo nổi bên phải màn hình
function showNotification(message, type = "success") {
    const box = document.createElement("div");
    box.textContent = message;

    const colors = {
        success: "#28a745",
        error: "#dc3545",
        info: "#3A7AFE"
    };

    box.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 14px 22px;
        background: ${colors[type] || "#3A7AFE"};
        color: white;
        border-radius: 8px;
        font-size: 14px;
        font-weight: 600;
        box-shadow: 0 3px 12px rgba(0,0,0,0.3);
        z-index: 9999;
        animation: fadeIn 0.3s ease;
    `;

    document.body.appendChild(box);

    setTimeout(() => {
        box.style.animation = "fadeOut 0.3s ease";
        setTimeout(() => box.remove(), 300);
    }, 3000);
}

// Animation CSS (không rút gọn)
const styleTag = document.createElement("style");
styleTag.innerHTML = `
@keyframes fadeIn { 
    from { opacity: 0; transform: translateY(-10px); } 
    to { opacity: 1; transform: translateY(0); } 
}
@keyframes fadeOut { 
    from { opacity: 1; transform: translateY(0); } 
    to { opacity: 0; transform: translateY(-10px); }
}`;
document.head.appendChild(styleTag);

// ===============================
//   CHUYỂN ĐỔI MÀN HÌNH SANG TỌA ĐỘ CANVAS
// ===============================

function screenToCanvas(screenX, screenY) {
    return {
        x: (screenX - offsetX) / scale,
        y: (screenY - offsetY) / scale
    };
}

// ======================================
//   PHẦN 2 — VẼ ĐỒ THỊ TRÊN CANVAS
// ======================================

// Vẽ mũi tên cho đồ thị có hướng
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

// Vẽ toàn bộ đồ thị
function drawGraph() {
    // Xóa toàn bộ canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!graphData.nodes || !graphData.edges) {
        console.error("Dữ liệu đồ thị không hợp lệ:", graphData);
        return;
    }

    // Lưu trạng thái
    ctx.save();

    // Áp dụng pan + zoom
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // ======= VẼ CẠNH =======
    graphData.edges.forEach(edge => {
        const sourceNode = graphData.nodes.find(n => n.id === edge.source);
        const targetNode = graphData.nodes.find(n => n.id === edge.target);
        if (!sourceNode || !targetNode) return;

        // Cạnh thuộc đường đi ngắn nhất?
        const isInPath = highlightedPath.length > 0 &&
            highlightedPath.some((nodeId, idx) => {
                if (idx < highlightedPath.length - 1) {
                    return (
                        nodeId === edge.source &&
                        highlightedPath[idx + 1] === edge.target
                    );
                }
                return false;
            });

        // Cạnh thuộc MST?
        const isInMST = mstEdges.some(e =>
           (String(e.source) === String(edge.source) &&
            String(e.target) === String(edge.target)) ||

           (!graphData.is_directed &&
            String(e.source) === String(edge.target) &&
            String(e.target) === String(edge.source))
        );


        // Cạnh thuộc đường Euler?
        const eulerIdx = eulerianEdges.findIndex(e =>
            (e.source === edge.source && e.target === edge.target) ||
            (!graphData.is_directed &&
                e.source === edge.target &&
                e.target === edge.source)
        );
        const isInEuler = eulerIdx >= 0 && eulerIdx < animationIndex;

        // Cạnh thuộc luồng cực đại?
        const flowEdge = flowEdges.find(
            e => e.source === edge.source && e.target === edge.target
        );
        const isInFlow = flowEdge !== undefined;

        // Thiết lập style cạnh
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

        // Vẽ đoạn thẳng
        ctx.beginPath();
        ctx.moveTo(sourceNode.x, sourceNode.y);
        ctx.lineTo(targetNode.x, targetNode.y);
        ctx.stroke();

        // Vẽ mũi tên nếu là đồ thị có hướng
        if (graphData.is_directed) {
            drawArrow(ctx, sourceNode.x, sourceNode.y, targetNode.x, targetNode.y);
        }

        // Vẽ trọng số
        const midX = (sourceNode.x + targetNode.x) / 2;
        const midY = (sourceNode.y + targetNode.y) / 2;

        if (flowEdge) {
            // Nếu là cạnh luồng, hiển thị flow/capacity
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(midX - 18, midY - 10, 36, 20);

            ctx.fillStyle = "#fd7e14";
            ctx.font = "bold 11px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(
                `${flowEdge.flow}/${flowEdge.capacity}`,
                midX,
                midY
            );
        } else if (edge.weight !== undefined && edge.weight !== 1) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(midX - 18, midY - 10, 36, 20);

            ctx.fillStyle = "#28a745";
            ctx.font = "bold 12px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(edge.weight.toFixed(1), midX, midY);
        }
    });

    // ======= VẼ ĐỈNH =======
    graphData.nodes.forEach(node => {
        const isSelected = selectedNode === node.id;
        const isConnecting = !!(connectingFromNode && connectingFromNode.id === node.id);
        const isInPath = highlightedPath.includes(node.id);

        const isInTraversal = traversalOrder.includes(node.id);
        const traversalIdx = traversalOrder.indexOf(node.id);
        const isCurrentTraversal =
            traversalIdx >= 0 && traversalIdx < animationIndex;

        const bipartiteColor = bipartiteColors[node.id];

        // Hình tròn
        ctx.beginPath();
        ctx.arc(node.x, node.y, 20, 0, Math.PI * 2);

        // Màu fill
        if (isConnecting) {
            ctx.fillStyle = "#ffc107";
        } else if (bipartiteColor === 0) {
            ctx.fillStyle = "#74c0fc";
        } else if (bipartiteColor === 1) {
            ctx.fillStyle = "#ffa94d";
        } else if (isCurrentTraversal) {
            ctx.fillStyle = "#51cf66";
        } else if (isInPath) {
            ctx.fillStyle = "#ff6b6b";
        } else if (isSelected) {
            ctx.fillStyle = "#f5576c";
        } else {
            ctx.fillStyle = "#a8dadc";
        }

        ctx.fill();

        // Viền
        if (bipartiteColor !== undefined) {
            ctx.strokeStyle = "#1971c2";
            ctx.lineWidth = 4;
        } else if (isCurrentTraversal) {
            ctx.strokeStyle = "#2f9e44";
            ctx.lineWidth = 4;
        } else if (isInPath) {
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

        // Vẽ thứ tự duyệt (BFS/DFS)
        if (isCurrentTraversal) {
            ctx.fillStyle = "#2f9e44";
            ctx.font = "bold 10px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(traversalIdx + 1, node.x, node.y - 30);
        }

        // Label tên đỉnh
        ctx.fillStyle = "#1d3557";
        ctx.font = "bold 14px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(node.id, node.x, node.y);
    });

    // Khôi phục transform
    ctx.restore();

    // Hướng dẫn kết nối cạnh (overlay)
    if (connectingMode && connectingFromNode) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
        ctx.fillRect(10, 10, 360, 30);
        ctx.fillStyle = "#ffc107";
        ctx.font = "bold 14px Arial";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(
            `🔗 Shift + Click vào đỉnh khác để nối với ${connectingFromNode.id}`,
            20,
            25
        );
    }

    // Hiển thị phần trăm zoom (overlay)
    ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
    ctx.fillRect(canvas.width - 140, canvas.height - 35, 130, 25);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px Arial";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`🔍 Zoom: ${(scale * 100).toFixed(0)}%`, canvas.width - 130, canvas.height - 22);
}

// Tải đồ thị ban đầu + cập nhật checkbox & stats
async function loadGraph() {
    try {
        const response = await fetch("/api/get_graph");
        const data = await response.json();

        graphData = data || graphData;

        const checkbox = document.getElementById("directedCheckbox");
        if (checkbox) {
            checkbox.checked = !!graphData.is_directed;
        }

        updateStats();
        drawGraph();

    } catch (err) {
        console.error("Lỗi loadGraph:", err);
        showNotification("❌ Không thể tải đồ thị", "error");
    }
}

// Chuyển đổi đồ thị vô hướng / có hướng
async function toggleDirected() {
    const checkbox = document.getElementById("directedCheckbox");
    const isDirected = checkbox.checked;

    try {
        const response = await fetch("/api/toggle_directed", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_directed: isDirected })
        });

        const result = await response.json();

        if (result.success) {
            await loadGraph();
            showNotification("✅ " + result.message, "success");
        } else {
            showNotification("❌ Có lỗi xảy ra", "error");
            checkbox.checked = !isDirected;
        }
    } catch (error) {
        console.error("Lỗi khi chuyển loại đồ thị:", error);
        showNotification("❌ Có lỗi xảy ra", "error");
        checkbox.checked = !isDirected;
    }
}

// ======================================
//   PHẦN 2 — TƯƠNG TÁC CHUỘT TRÊN CANVAS
// ======================================

// Tạo đỉnh tại vị trí bất kỳ khi Ctrl + Click (logic sẽ dùng lại)
async function createNodeAtPosition(x, y) {
    const nodeId = prompt("⭐ Nhập tên cho đỉnh mới:");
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
            showNotification(`✅ Đã tạo đỉnh ${nodeId} tại vị trí click`, "success");
        } else {
            showNotification("❌ " + result.message, "error");
        }
    } catch (err) {
        console.error("Lỗi khi tạo đỉnh:", err);
        showNotification("❌ Có lỗi xảy ra khi tạo đỉnh", "error");
    }
}

// Kết nối 2 đỉnh với nhau (logic dùng lại cho Connect Mode)
async function connectNodes(node1, node2) {
    const weight = prompt(`🔗 Nhập trọng số cho cạnh ${node1} - ${node2}:`, "1");
    if (weight === null) return;

    const w = parseFloat(weight) || 1;

    try {
        const response = await fetch("/api/add_edge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node1, node2, weight: w })
        });
        const result = await response.json();
        if (result.success) {
            await loadGraph();
            showNotification(
                `✅ Đã nối cạnh ${node1} - ${node2} (trọng số: ${w})`,
                "success"
            );
        } else {
            showNotification("❌ " + result.message, "error");
        }
    } catch (err) {
        console.error("Lỗi khi nối cạnh:", err);
        showNotification("❌ Có lỗi xảy ra khi nối cạnh", "error");
    }
}

// Cập nhật vị trí đỉnh lên backend
async function updateNodePosition(nodeId, x, y) {
    try {
        await fetch("/api/update_position", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node_id: nodeId, x, y })
        });
    } catch (err) {
        console.error("Lỗi khi cập nhật vị trí:", err);
    }
}

// MOUSE DOWN
canvas.addEventListener("mousedown", function (e) {
    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const { x, y } = screenToCanvas(screenX, screenY);

    // Nhấn chuột phải / chuột giữa / Alt + Left => PAN
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.altKey)) {
        isPanning = true;
        panStart = { x: screenX - offsetX, y: screenY - offsetY };
        canvas.style.cursor = "grabbing";
        e.preventDefault();
        return;
    }

    // Tìm đỉnh được click
    let clickedNode = null;
    for (let node of graphData.nodes) {
        const dist = Math.sqrt((x - node.x) ** 2 + (y - node.y) ** 2);
        if (dist <= 20) {
            clickedNode = node;
            break;
        }
    }

    if (clickedNode) {
        // Nếu Shift + click => chế độ nối cạnh
        if (e.shiftKey) {
            if (!connectingFromNode) {
                connectingFromNode = clickedNode;
                connectingMode = true;
                selectedNode = clickedNode.id;
                showNotification(
                    `🔗 Đang nối từ đỉnh ${clickedNode.id}. Shift + click đỉnh khác để nối.`,
                    "info"
                );
                drawGraph();
            } else if (connectingFromNode.id !== clickedNode.id) {
                connectNodes(connectingFromNode.id, clickedNode.id);
                connectingFromNode = null;
                connectingMode = false;
            }
            return;
        } else {
            // Kéo đỉnh
            connectingFromNode = null;
            connectingMode = false;
            selectedNode = clickedNode.id;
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
canvas.addEventListener("mousemove", function (e) {
    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;

    // Pan
    if (isPanning) {
        offsetX = screenX - panStart.x;
        offsetY = screenY - panStart.y;
        drawGraph();
        return;
    }

    // Kéo đỉnh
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
canvas.addEventListener("mouseup", function () {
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
canvas.addEventListener("mouseleave", function () {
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
canvas.addEventListener("wheel", function (e) {
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const worldBefore = screenToCanvas(mouseX, mouseY);

    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    const newScale = scale * zoomFactor;

    if (newScale >= 0.2 && newScale <= 5) {
        scale = newScale;

        const worldAfter = screenToCanvas(mouseX, mouseY);
        offsetX += (worldAfter.x - worldBefore.x) * scale;
        offsetY += (worldAfter.y - worldBefore.y) * scale;

        drawGraph();
    }
}, { passive: false });

// Vô hiệu hóa menu chuột phải trên canvas
canvas.addEventListener("contextmenu", function (e) {
    e.preventDefault();
});

// Tự resize canvas theo kích thước thực tế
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
resizeCanvasToDisplaySize();

// ======================================
//   PHẦN 3 — CRUD ĐỒ THỊ & LAYOUT & LƯU/TẢI
// ======================================

/**
 * XÓA TOÀN BỘ ĐỒ THỊ
 */
async function clearAll() {
    if (!confirm("⚠️ Bạn có chắc chắn muốn xóa toàn bộ đồ thị không?\nHành động này không thể hoàn tác!")) {
        return;
    }

    try {
        const response = await fetch("/api/clear_all", {
            method: "POST",
            headers: { "Content-Type": "application/json" }
        });

        const result = await response.json();

        if (result.success) {
            // Reset trạng thái highlight
            highlightedPath = [];
            traversalOrder = [];
            animationIndex = 0;
            bipartiteColors = [];
            mstEdges = [];
            eulerianEdges = [];
            flowEdges = [];
            if (animationInterval) {
                clearInterval(animationInterval);
                animationInterval = null;
            }

            selectedNode = null;
            draggingNode = null;
            connectingMode = false;
            connectingFromNode = null;

            await loadGraph();
            closeResult();
            showNotification("✅ Đã xóa toàn bộ đồ thị!", "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể xóa đồ thị"), "error");
        }
    } catch (err) {
        console.error("Lỗi khi clearAll:", err);
        showNotification("❌ Có lỗi xảy ra khi xóa đồ thị", "error");
    }
}

/**
 * ÁP DỤNG SPRING LAYOUT (Force-directed layout)
 */
async function applySpringLayout() {
    try {
        const response = await fetch("/api/spring_layout", {
            method: "POST",
            headers: { "Content-Type": "application/json" }
        });
        const result = await response.json();

        if (result.success) {
            await loadGraph();
            showNotification("✅ Đã áp dụng bố cục Spring Layout!", "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể áp dụng layout"), "error");
        }
    } catch (err) {
        console.error("Lỗi khi áp dụng spring_layout:", err);
        showNotification("❌ Có lỗi xảy ra khi áp dụng layout", "error");
    }
}

/**
 * ÁP DỤNG CIRCULAR LAYOUT
 */
async function applyCircularLayout() {
    try {
        const response = await fetch("/api/circular_layout", {
            method: "POST",
            headers: { "Content-Type": "application/json" }
        });
        const result = await response.json();

        if (result.success) {
            await loadGraph();
            showNotification("✅ Đã áp dụng bố cục Circular Layout!", "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể áp dụng layout"), "error");
        }
    } catch (err) {
        console.error("Lỗi khi áp dụng circular_layout:", err);
        showNotification("❌ Có lỗi xảy ra khi áp dụng layout", "error");
    }
}

// ======================================
//   DIALOG THÊM / XÓA ĐỈNH & CẠNH (UI MỚI)
// ======================================

/**
 * DIALOG — THÊM ĐỈNH
 * Gắn với nút: onclick="addNodeDialog()"
 */
function addNodeDialog() {
    openModal(`
        <h2>➕ Thêm đỉnh mới</h2>
        <p style="font-size:13px;color:#666;">Nhập tên đỉnh (ví dụ: A, B, C...)</p>
        <input id="dlgNodeId" placeholder="Tên đỉnh">
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px;">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitAddNode()">Thêm</button>
        </div>
    `);
}

/**
 * SUBMIT — THÊM ĐỈNH
 */
async function submitAddNode() {
    const input = document.getElementById("dlgNodeId");
    if (!input) return;
    const nodeId = input.value.trim();

    if (!nodeId) {
        showNotification("⚠️ Vui lòng nhập tên đỉnh", "error");
        return;
    }

    // Random vị trí quanh tâm canvas
    const x = canvas.width / 2 + (Math.random() * 200 - 100);
    const y = canvas.height / 2 + (Math.random() * 200 - 100);

    try {
        const response = await fetch("/api/add_node", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node_id: nodeId, x, y })
        });

        const result = await response.json();

        if (result.success) {
            closeModalGlobal();
            await loadGraph();
            showNotification(`✅ Đã thêm đỉnh ${nodeId}`, "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể thêm đỉnh"), "error");
        }
    } catch (err) {
        console.error("Lỗi khi thêm đỉnh:", err);
        showNotification("❌ Có lỗi xảy ra khi thêm đỉnh", "error");
    }
}

// ===============================
//   LEAFLET MAP – KHỞI TẠO & ROUTING
// ===============================

// Khởi tạo Leaflet lần đầu
function initLeafletMap() {
    if (mapInitialized) return;

    const mapDiv = document.getElementById("mapContainer");
    if (!mapDiv) {
        console.error("Không tìm thấy #mapContainer");
        return;
    }

    // Default: trung tâm HCM
    map = L.map("mapContainer").setView([10.7769, 106.7009], 13);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    // Bắt sự kiện click để chọn A, B
    map.on("click", onMapClick);

    mapInitialized = true;

    showNotification("🗺 Đã khởi tạo bản đồ. Click chọn điểm A, rồi điểm B.", "info");
}

// Đổi chế độ (walking / motorbike) từ select trên toolbar
function setMapMode(mode) {
    if (mode !== "walking" && mode !== "motorbike") {
        return;
    }
    mapMode = mode;
    showNotification(
        mode === "walking"
            ? "🚶 Đang ở chế độ đi bộ"
            : "🏍 Đang ở chế độ xe máy (đường ô tô)",
        "info"
    );
    // Nếu đã có tuyến đường thì tính lại theo mode mới
    if (pointA && pointB) {
        requestRoute();
    }
}

// Xóa tuyến đường + điểm A/B
function resetMapRoute() {
    if (markerA) {
        map.removeLayer(markerA);
        markerA = null;
    }
    if (markerB) {
        map.removeLayer(markerB);
        markerB = null;
    }
    if (routeLayer) {
        map.removeLayer(routeLayer);
        routeLayer = null;
    }
    pointA = null;
    pointB = null;

    showResult("Đã xóa tuyến đường trên bản đồ.");
    showNotification("🧹 Đã xóa điểm A, B và tuyến đường.", "success");
}

// Click trên bản đồ để chọn A/B
function onMapClick(e) {
    const lat = e.latlng.lat;
    const lng = e.latlng.lng;

    if (!pointA) {
        // Chọn A
        pointA = { lat, lng };
        if (markerA) map.removeLayer(markerA);
        markerA = L.marker([lat, lng], { draggable: false }).addTo(map);
        markerA.bindPopup("Điểm A").openPopup();
        showNotification("✅ Đã chọn điểm A. Click lần nữa để chọn điểm B.", "success");
    } else if (!pointB) {
        // Chọn B
        pointB = { lat, lng };
        if (markerB) map.removeLayer(markerB);
        markerB = L.marker([lat, lng], { draggable: false }).addTo(map);
        markerB.bindPopup("Điểm B").openPopup();
        showNotification("✅ Đã chọn điểm B. Đang tính tuyến đường...", "success");

        requestRoute();
    } else {
        // Nếu đã có A & B rồi, click lần nữa sẽ reset để chọn A mới
        resetMapRoute();
        pointA = { lat, lng };
        markerA = L.marker([lat, lng], { draggable: false }).addTo(map);
        markerA.bindPopup("Điểm A").openPopup();
        showNotification("🔁 Bắt đầu lại. Đã chọn điểm A mới.", "info");
    }
}

// Gọi API routing OpenStreetMap
async function requestRoute() {
    if (!pointA || !pointB) return;

    try {
        // Dùng service routing.openstreetmap.de (OSRM)
        // walking  -> routed-foot/route/v1/foot
        // motorbike -> routed-car/route/v1/driving (đường ô tô)
        const baseUrl =
            mapMode === "walking"
                ? "https://routing.openstreetmap.de/routed-foot/route/v1/foot"
                : "https://routing.openstreetmap.de/routed-car/route/v1/driving";

        const url = `${baseUrl}/${pointA.lng},${pointA.lat};${pointB.lng},${pointB.lat}?overview=full&geometries=geojson`;

        const resp = await fetch(url);
        if (!resp.ok) {
            throw new Error("Routing API error: " + resp.status);
        }

        const data = await resp.json();
        if (!data.routes || data.routes.length === 0) {
            throw new Error("Không tìm thấy tuyến đường phù hợp");
        }

        const route = data.routes[0];
        const distanceKm = (route.distance / 1000).toFixed(2);
        const durationMin = (route.duration / 60).toFixed(1);

        // Xoá route cũ nếu có
        if (routeLayer) {
            map.removeLayer(routeLayer);
            routeLayer = null;
        }

        // Vẽ polyline
        routeLayer = L.geoJSON(route.geometry, {
            style: {
                color: mapMode === "walking" ? "#3A7AFE" : "#ff6b6b",
                weight: 5
            }
        }).addTo(map);

        // Fit map theo route
        map.fitBounds(routeLayer.getBounds(), { padding: [40, 40] });

        const modeLabel =
            mapMode === "walking"
                ? "Đi bộ (routed-foot)"
                : "Xe máy (đường ô tô – routed-car)";

        showResult(`
            <h2>🗺 Tuyến đường thực tế</h2>
            <p><b>Chế độ:</b> ${modeLabel}</p>
            <p><b>Khoảng cách:</b> ${distanceKm} km</p>
            <p><b>Thời gian ước tính:</b> ${durationMin} phút</p>
            <p>Điểm A: (${pointA.lat.toFixed(5)}, ${pointA.lng.toFixed(5)})</p>
            <p>Điểm B: (${pointB.lat.toFixed(5)}, ${pointB.lng.toFixed(5)})</p>
            <p style="font-size:12px;color:#666;margin-top:8px;">
                Dữ liệu tuyến đường lấy từ dịch vụ routing.openstreetmap.de (OSRM).
            </p>
        `);

        showNotification("✅ Đã vẽ tuyến đường thực tế!", "success");

    } catch (err) {
        console.error("Lỗi routing:", err);
        showResult(`
            <h2>❌ Lỗi khi lấy tuyến đường</h2>
            <p>${err.message}</p>
        `);
        showNotification("❌ Không thể lấy tuyến đường. Thử lại vị trí khác.", "error");
    }
}

/**
 * DIALOG — THÊM CẠNH
 * Gắn với nút: onclick="addEdgeDialog()"
 */
function addEdgeDialog() {
    openModal(`
        <h2>🔗 Thêm cạnh mới</h2>
        <p style="font-size:13px;color:#666;">Nhập hai đỉnh và trọng số (mặc định = 1)</p>
        <input id="dlgEdgeN1" placeholder="Đỉnh 1 (ví dụ: A)">
        <input id="dlgEdgeN2" placeholder="Đỉnh 2 (ví dụ: B)">
        <input id="dlgEdgeW" placeholder="Trọng số" value="1" type="number" step="0.1">
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px;">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitAddEdge()">Thêm</button>
        </div>
    `);
}

/**
 * SUBMIT — THÊM CẠNH
 */
async function submitAddEdge() {
    const n1Input = document.getElementById("dlgEdgeN1");
    const n2Input = document.getElementById("dlgEdgeN2");
    const wInput = document.getElementById("dlgEdgeW");

    if (!n1Input || !n2Input || !wInput) return;

    const node1 = n1Input.value.trim();
    const node2 = n2Input.value.trim();
    const weight = parseFloat(wInput.value) || 1;

    if (!node1 || !node2) {
        showNotification("⚠️ Vui lòng nhập đầy đủ hai đỉnh", "error");
        return;
    }

    try {
        const response = await fetch("/api/add_edge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node1, node2, weight })
        });
        const result = await response.json();

        if (result.success) {
            closeModalGlobal();
            await loadGraph();
            showNotification(`✅ Đã thêm cạnh ${node1} - ${node2} (w=${weight})`, "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể thêm cạnh"), "error");
        }
    } catch (err) {
        console.error("Lỗi khi thêm cạnh:", err);
        showNotification("❌ Có lỗi xảy ra khi thêm cạnh", "error");
    }
}

/**
 * DIALOG — XÓA ĐỈNH
 * Gắn với nút: onclick="removeNodeDialog()"
 */
function removeNodeDialog() {
    openModal(`
        <h2>🗑 Xóa đỉnh</h2>
        <p style="font-size:13px;color:#666;">Nhập tên đỉnh cần xóa (tất cả cạnh liên quan cũng bị xóa)</p>
        <input id="dlgRemoveNode" placeholder="Tên đỉnh cần xóa">
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px;">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitRemoveNode()">Xóa</button>
        </div>
    `);
}

/**
 * SUBMIT — XÓA ĐỈNH
 */
async function submitRemoveNode() {
    const input = document.getElementById("dlgRemoveNode");
    if (!input) return;

    const nodeId = input.value.trim();
    if (!nodeId) {
        showNotification("⚠️ Vui lòng nhập đỉnh cần xóa", "error");
        return;
    }

    if (!confirm(`⚠️ Bạn có chắc muốn xóa đỉnh ${nodeId} và tất cả cạnh liên quan?`)) {
        return;
    }

    try {
        const response = await fetch("/api/remove_node", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node_id: nodeId })
        });
        const result = await response.json();

        if (result.success) {
            closeModalGlobal();
            await loadGraph();
            showNotification("✅ " + result.message, "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể xóa đỉnh"), "error");
        }
    } catch (err) {
        console.error("Lỗi khi xóa đỉnh:", err);
        showNotification("❌ Có lỗi xảy ra khi xóa đỉnh", "error");
    }
}

/**
 * DIALOG — XÓA CẠNH
 * Gắn với nút: onclick="removeEdgeDialog()"
 */
function removeEdgeDialog() {
    openModal(`
        <h2>✂ Xóa cạnh</h2>
        <p style="font-size:13px;color:#666;">Nhập hai đỉnh của cạnh cần xóa</p>
        <input id="dlgRemoveE1" placeholder="Đỉnh 1">
        <input id="dlgRemoveE2" placeholder="Đỉnh 2">
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px;">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitRemoveEdge()">Xóa</button>
        </div>
    `);
}

/**
 * SUBMIT — XÓA CẠNH
 */
async function submitRemoveEdge() {
    const n1Input = document.getElementById("dlgRemoveE1");
    const n2Input = document.getElementById("dlgRemoveE2");
    if (!n1Input || !n2Input) return;

    const node1 = n1Input.value.trim();
    const node2 = n2Input.value.trim();

    if (!node1 || !node2) {
        showNotification("⚠️ Vui lòng nhập đủ hai đỉnh", "error");
        return;
    }

    if (!confirm(`⚠️ Bạn có chắc muốn xóa cạnh ${node1}-${node2}?`)) {
        return;
    }

    try {
        const response = await fetch("/api/remove_edge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node1, node2 })
        });
        const result = await response.json();

        if (result.success) {
            closeModalGlobal();
            await loadGraph();
            showNotification("✅ " + result.message, "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể xóa cạnh"), "error");
        }
    } catch (err) {
        console.error("Lỗi khi xóa cạnh:", err);
        showNotification("❌ Có lỗi xảy ra khi xóa cạnh", "error");
    }
}

// ======================================
//   LƯU / TẢI ĐỒ THỊ (EXPORT / IMPORT JSON)
// ======================================

// Tạo input file ẩn dùng chung
const hiddenFileInput = document.createElement("input");
hiddenFileInput.type = "file";
hiddenFileInput.accept = ".json,application/json";
hiddenFileInput.style.display = "none";
document.body.appendChild(hiddenFileInput);
hiddenFileInput.addEventListener("change", handleFileUpload);

/**
 * MỞ DIALOG LƯU ĐỒ THỊ
 * Gắn với nút: onclick="saveGraphDialog()"
 */
function saveGraphDialog() {
    const defaultName = `graph_${new Date().getFullYear()}${(new Date().getMonth()+1)
        .toString().padStart(2,"0")}${new Date().getDate().toString().padStart(2,"0")}`;

    openModal(`
        <h2>💾 Lưu đồ thị ra file</h2>
        <p style="font-size:13px;color:#666;">Đồ thị sẽ được xuất ra file JSON và tải xuống máy của bạn.</p>
        <input id="saveFilename" placeholder="Tên file (không cần .json)" value="${defaultName}">
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px;">
            <button class="btn-secondary" onclick="closeModalGlobal()">Hủy</button>
            <button class="btn-primary" onclick="submitSaveGraph()">Tải xuống</button>
        </div>
    `);
}

/**
 * SUBMIT — LƯU ĐỒ THỊ (EXPORT JSON & DOWNLOAD)
 */
async function submitSaveGraph() {
    const input = document.getElementById("saveFilename");
    if (!input) return;

    let filename = input.value.trim();
    if (!filename) {
        showNotification("⚠️ Vui lòng nhập tên file", "error");
        return;
    }
    if (!filename.toLowerCase().endsWith(".json")) {
        filename += ".json";
    }

    try {
        const response = await fetch("/api/export_graph");
        const result = await response.json();

        if (result.success && result.data) {
            const dataStr = JSON.stringify(result.data, null, 2);
            const blob = new Blob([dataStr], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            closeModalGlobal();
            showNotification("✅ Đã tải file đồ thị về máy!", "success");
        } else {
            showNotification("❌ " + (result.message || "Không thể export đồ thị"), "error");
        }
    } catch (err) {
        console.error("Lỗi khi export_graph:", err);
        showNotification("❌ Có lỗi xảy ra khi export đồ thị", "error");
    }
}

/**
 * MỞ DIALOG CHỌN FILE ĐỂ TẢI LÊN
 * Gắn với nút: onclick="loadGraphDialog()"
 */
function loadGraphDialog() {
    hiddenFileInput.value = "";
    hiddenFileInput.click();
}

/**
 * XỬ LÝ FILE JSON NGƯỜI DÙNG CHỌN
 */
async function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".json")) {
        showNotification("⚠️ Vui lòng chọn file JSON!", "error");
        return;
    }

    try {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const importedData = JSON.parse(e.target.result);

                const response = await fetch("/api/import_graph", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(importedData)
                });

                const result = await response.json();

                if (result.success) {
                    await loadGraph();
                    showNotification("✅ " + result.message, "success");
                } else {
                    showNotification("❌ " + (result.message || "Không thể import đồ thị"), "error");
                }
            } catch (parseErr) {
                console.error("Lỗi parse JSON:", parseErr);
                showNotification("❌ File JSON không hợp lệ!", "error");
            }
        };
        reader.readAsText(file);
    } catch (err) {
        console.error("Lỗi khi đọc file:", err);
        showNotification("❌ Có lỗi xảy ra khi đọc file", "error");
    }
}

// =======================================
//   PHẦN 4 — TẤT CẢ THUẬT TOÁN CHÍNH
// =======================================
//
//  Các thuật toán đều gọi API Flask backend
//  và dùng showResult() để hiển thị panel kết quả
//  đồng thời highlight đồ thị trên canvas.
// =======================================


// Xóa highlight + animation
function resetHighlights() {
    highlightedPath = [];
    bipartiteColors = {};
    traversalOrder = [];
    mstEdges = [];
    eulerianEdges = [];
    flowEdges = [];
    animationIndex = 0;
    if (animationInterval) {
        clearInterval(animationInterval);
        animationInterval = null;
    }
}



// =====================================================
//   1) SHORTEST PATH — Dijkstra/Bellman-Ford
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
        const response = await fetch("/api/shortest_path", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ source, target })
        });

        const result = await response.json();

        if (result.success) {
            highlightedPath = result.path;

            drawGraph();

            showResult(`
                <h2>🔍 Đường đi ngắn nhất</h2>
                <p><b>Từ:</b> ${source}</p>
                <p><b>Đến:</b> ${target}</p>
                <p><b>Chiều dài:</b> ${result.distance}</p>
                <p><b>Đường đi:</b> ${result.path.join(" → ")}</p>
            `);

            showNotification("✅ Đã tìm được đường đi ngắn nhất!", "success");
        } else {
            showResult(`
                <h2>❌ Không tìm thấy đường đi</h2>
                <p>${result.message}</p>
            `);
            showNotification(result.message, "error");
        }
    } catch (err) {
        console.error("Lỗi shortest_path:", err);
        showNotification("❌ Lỗi khi tìm đường đi", "error");
    }
}



// =====================================================
//   2) BFS — Duyệt theo chiều rộng + Animation
// =====================================================

async function runBFS() {
    const start = document.getElementById("inpTraversalStart").value.trim();
    if (!start) {
        showNotification("⚠️ Vui lòng nhập đỉnh bắt đầu BFS", "error");
        return;
    }

    resetHighlights();

    try {
        const response = await fetch("/api/bfs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ start_node: start })
        });

        const result = await response.json();

        if (result.success) {
            traversalOrder = result.order;
            animationIndex = 0;

            animationInterval = setInterval(() => {
                animationIndex++;
                drawGraph();
                if (animationIndex >= traversalOrder.length) {
                    clearInterval(animationInterval);
                }
            }, 500);

            showResult(`
                <h2>🔵 BFS – Duyệt theo chiều rộng</h2>
                <p><b>Bắt đầu:</b> ${start}</p>
                <p><b>Thứ tự duyệt:</b> ${result.order.join(" → ")}</p>
            `);

            showNotification("✅ BFS đang chạy...", "success");
        } else {
            showNotification(result.message, "error");
        }
    } catch (err) {
        console.error("BFS error:", err);
        showNotification("❌ Lỗi khi chạy BFS", "error");
    }
}



// =====================================================
//   3) DFS — Duyệt theo chiều sâu + Animation
// =====================================================

async function runDFS() {
    const start = document.getElementById("inpTraversalStart").value.trim();
    if (!start) {
        showNotification("⚠️ Vui lòng nhập đỉnh bắt đầu DFS", "error");
        return;
    }

    resetHighlights();

    try {
        const response = await fetch("/api/dfs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ start_node: start })
        });

        const result = await response.json();

        if (result.success) {
            traversalOrder = result.order;
            animationIndex = 0;

            animationInterval = setInterval(() => {
                animationIndex++;
                drawGraph();
                if (animationIndex >= traversalOrder.length) {
                    clearInterval(animationInterval);
                }
            }, 500);

            showResult(`
                <h2>🟢 DFS – Duyệt theo chiều sâu</h2>
                <p><b>Bắt đầu:</b> ${start}</p>
                <p><b>Thứ tự duyệt:</b> ${result.order.join(" → ")}</p>
            `);

            showNotification("✅ DFS đang chạy...", "success");
        } else {
            showNotification(result.message, "error");
        }
    } catch (err) {
        console.error("DFS error:", err);
        showNotification("❌ Lỗi khi chạy DFS", "error");
    }
}



// =====================================================
//   4) KIỂM TRA ĐỒ THỊ 2 PHÍA – Bipartite Graph
// =====================================================

async function checkBipartite() {
    resetHighlights();

    try {
        const response = await fetch("/api/check_bipartite");
        const result = await response.json();

        if (result.success) {
            if (result.is_bipartite) {
                bipartiteColors = result.color_dict;
                drawGraph();

                showResult(`
                    <h2>🎨 Đồ thị 2 phía (Bipartite)</h2>
                    <p><b>Tập 1:</b> ${result.part1.join(", ")}</p>
                    <p><b>Tập 2:</b> ${result.part2.join(", ")}</p>
                `);

                showNotification("✅ Đây là đồ thị 2 phía!", "success");
            } else {
                showResult(`
                    <h2>❌ Không phải đồ thị 2 phía</h2>
                    <p>${result.message}</p>
                `);

                showNotification("❌ Không phải Bipartite", "error");
            }
        }
    } catch (err) {
        console.error("Bipartite error:", err);
        showNotification("❌ Lỗi khi kiểm tra đồ thị 2 phía", "error");
    }
}



// =====================================================
//   5) PRIM – Minimum Spanning Tree
// =====================================================

async function runPrim() {
    resetHighlights();

    try {
        const response = await fetch("/api/prim_mst");
        const result = await response.json();

        if (result.success) {
            mstEdges = result.edges;
            drawGraph();

            showResult(`
                <h2>🌲 Cây khung nhỏ nhất – Prim</h2>
                <p><b>Các cạnh trong MST:</b></p>
                <pre>${JSON.stringify(result.edges, null, 2)}</pre>
                <p><b>Tổng trọng số:</b> ${result.total_weight}</p>
            `);

            showNotification("✅ Đã tìm MST bằng Prim!", "success");
        } else {
            showNotification("❌ " + result.message, "error");
        }
    } catch (err) {
        console.error("Prim error:", err);
        showNotification("❌ Lỗi khi chạy Prim", "error");
    }
}



// =====================================================
//   6) KRUSKAL – Minimum Spanning Tree
// =====================================================

async function runKruskal() {
    resetHighlights();

    try {
        const response = await fetch("/api/kruskal_mst");
        const result = await response.json();

        if (result.success) {
            mstEdges = result.edges;
            drawGraph();

            showResult(`
                <h2>🌳 Cây khung nhỏ nhất – Kruskal</h2>
                <p><b>Các cạnh trong MST:</b></p>
                <pre>${JSON.stringify(result.edges, null, 2)}</pre>
                <p><b>Tổng trọng số:</b> ${result.total_weight}</p>
            `);

            showNotification("✅ Đã tìm MST bằng Kruskal!", "success");
        } else {
            showNotification("❌ " + result.message, "error");
        }
    } catch (err) {
        console.error("Kruskal error:", err);
        showNotification("❌ Lỗi khi chạy Kruskal", "error");
    }
}



// =====================================================
//   7) FLEURY – Euler Path
// =====================================================

async function runFleury() {
    resetHighlights();

    try {
        const response = await fetch("/api/eulerian_path");
        const result = await response.json();

        if (result.success) {
            eulerianEdges = result.edges;
            animationIndex = 0;

            animationInterval = setInterval(() => {
                animationIndex++;
                drawGraph();
                if (animationIndex >= eulerianEdges.length) {
                    clearInterval(animationInterval);
                }
            }, 600);

            showResult(`
                <h2>🔄 Đường đi Euler – Fleury</h2>
                <pre>${JSON.stringify(result.edges, null, 2)}</pre>
            `);

            showNotification("✅ Đã tìm đường Euler!", "success");
        } else {
            showNotification("❌ " + result.message, "error");
        }
    } catch (err) {
        console.error("Fleury error:", err);
        showNotification("❌ Lỗi khi chạy Fleury", "error");
    }
}



// =====================================================
//   8) HIERHOLZER – Euler Cycle
// =====================================================

async function runHierholzer() {
    resetHighlights();

    try {
        const response = await fetch("/api/hierholzer");
        const result = await response.json();

        if (result.success) {
            eulerianEdges = result.edges;
            animationIndex = 0;

            animationInterval = setInterval(() => {
                animationIndex++;
                drawGraph();
                if (animationIndex >= eulerianEdges.length) {
                    clearInterval(animationInterval);
                }
            }, 600);

            showResult(`
                <h2>🔁 Chu trình Euler – Hierholzer</h2>
                <pre>${JSON.stringify(result.edges, null, 2)}</pre>
            `);

            showNotification("✅ Đã tìm chu trình Euler!", "success");
        } else {
            showNotification("❌ " + result.message, "error");
        }
    } catch (err) {
        console.error("Hierholzer error:", err);
        showNotification("❌ Lỗi khi chạy Hierholzer", "error");
    }
}



// =====================================================
//   9) FORD–FULKERSON – Maximum Flow
// =====================================================

async function runMaxFlow() {
    const s = document.getElementById("inpFlowSource").value.trim();
    const t = document.getElementById("inpFlowSink").value.trim();

    if (!s || !t) {
        showNotification("⚠️ Vui lòng nhập đỉnh nguồn và đỉnh đích", "error");
        return;
    }

    resetHighlights();

    try {
        const response = await fetch("/api/ford_fulkerson", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ source: s, sink: t })
        });

        const result = await response.json();

        if (result.success) {
            flowEdges = result.flow_edges;
            drawGraph();

            showResult(`
                <h2>💧 Luồng cực đại – Ford-Fulkerson</h2>
                <p><b>Max Flow:</b> ${result.max_flow}</p>
                <pre>${JSON.stringify(result.flow_edges, null, 2)}</pre>
            `);

            showNotification("✅ Đã tìm luồng cực đại!", "success");
        } else {
            showNotification("❌ " + result.message, "error");
        }
    } catch (err) {
        console.error("MaxFlow error:", err);
        showNotification("❌ Lỗi khi chạy Ford-Fulkerson", "error");
    }
}

// =======================================================
//   PHẦN 5 — BIỂU DIỄN ĐỒ THỊ (Matrix / List / Edge List)
// =======================================================

async function showRepresentations() {
    try {
        const response = await fetch("/api/get_representations");
        const result = await response.json();

        if (!result.success) {
            showNotification("❌ " + result.message, "error");
            return;
        }

        const nodes = result.nodes;
        const matrix = result.adjacency_matrix;
        const adjList = result.adjacency_list;
        const edgeList = result.edge_list;
        const isDirected = result.is_directed;

        // ================ 1) MA TRẬN KỀ
        let matrixHTML = `
            <h2>🧮 Ma Trận Kề (Adjacency Matrix)</h2>
            <table class="repr-table">
                <tr>
                    <th></th>
                    ${nodes.map(n => `<th>${n}</th>`).join("")}
                </tr>
        `;

        for (let i = 0; i < nodes.length; i++) {
            matrixHTML += `<tr><th>${nodes[i]}</th>`;
            for (let j = 0; j < nodes.length; j++) {
                const val = matrix[i][j];
                const color = val > 0 ? "#d4edda" : "white";
                matrixHTML += `<td style="background:${color}">${val}</td>`;
            }
            matrixHTML += "</tr>";
        }
        matrixHTML += "</table>";

        // ================ 2) DANH SÁCH KỀ
        let listHTML = `
            <h2>📋 Danh Sách Kề (Adjacency List)</h2>
            <div class="repr-list">
        `;

        Object.keys(adjList).forEach(node => {
            const neighbors = adjList[node];
            const text = neighbors.length === 0
                ? "∅"
                : neighbors
                    .map(n => n.weight !== 1 ? `${n.node}(${n.weight})` : n.node)
                    .join(", ");

            listHTML += `<p><b>${node}</b> → ${text}</p>`;
        });

        listHTML += "</div>";

        // ================ 3) DANH SÁCH CẠNH
        let edgeHTML = `
            <h2>🔗 Danh Sách Cạnh (Edge List)</h2>
            <table class="repr-table">
                <tr>
                    <th>#</th>
                    <th>Source</th>
                    <th>${isDirected ? "→" : "↔"}</th>
                    <th>Target</th>
                    <th>Weight</th>
                </tr>
        `;

        edgeList.forEach((e, i) => {
            edgeHTML += `
                <tr>
                    <td>${i + 1}</td>
                    <td>${e.source}</td>
                    <td>${isDirected ? "→" : "↔"}</td>
                    <td>${e.target}</td>
                    <td>${e.weight}</td>
                </tr>
            `;
        });

        edgeHTML += "</table>";

        // Gộp tất cả vào modal
        openModal(`
            <div style="max-height:80vh; overflow-y:auto;">
                ${matrixHTML}
                <hr>
                ${listHTML}
                <hr>
                ${edgeHTML}
            </div>
        `);

    } catch (err) {
        console.error("Lỗi showRepresentations:", err);
        showNotification("❌ Không thể hiển thị biểu diễn đồ thị", "error");
    }
}



// =======================================================
//   PHẦN 5.2 — UPDATE STATS
// =======================================================

function updateStats() {
    try {
        document.getElementById("statNodes").textContent = graphData.stats.num_nodes;
        document.getElementById("statEdges").textContent = graphData.stats.num_edges;
        document.getElementById("statDensity").textContent = graphData.stats.density.toFixed(3);
        document.getElementById("statConnected").textContent = graphData.stats.is_connected ? "Có" : "Không";
    } catch (err) {
        console.warn("Không tìm thấy stat panel UI mới, bỏ qua.");
    }
}



// =======================================================
//   PHẦN 5.3 — RESET TOÀN BỘ HIGHLIGHT (Helper)
// =======================================================

function clearAllHighlights() {
    highlightedPath = [];
    traversalOrder = [];
    bipartiteColors = {};
    mstEdges = [];
    eulerianEdges = [];
    flowEdges = [];

    if (animationInterval) {
        clearInterval(animationInterval);
        animationInterval = null;
    }

    drawGraph();
}



// =======================================================
//   PHẦN 5.4 — TẢI ĐỒ THỊ KHI TRANG MỞ LẦN ĐẦU
// =======================================================

window.onload = () => {
    loadGraph();
};
