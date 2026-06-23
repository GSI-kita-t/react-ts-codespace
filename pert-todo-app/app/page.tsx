'use client';

import React, { useState, useCallback, useRef, useMemo } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  Connection,
  Handle,
  Position,
  ReactFlowProvider,
  useReactFlow,
  Node,
  Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

// ==========================================
// 1. カスタムノードの定義
// ==========================================
const TaskNode = ({ data }: any) => (
  <div className="px-4 py-3 shadow-md rounded-md bg-white border-2 border-blue-500 min-w-[150px]">
    <Handle type="target" position={Position.Left} className="w-2 h-2 !bg-blue-500" />
    <div className="flex items-center">
      <span className="mr-2">🟩</span>
      <div className="text-sm font-bold">{data.label}</div>
    </div>
    <Handle type="source" position={Position.Right} className="w-2 h-2 !bg-blue-500" />
  </div>
);

const PertNode = ({ data }: any) => (
  <div className="px-4 py-3 shadow-md rounded-md bg-purple-50 border-4 border-double border-purple-500 min-w-[150px]">
    <Handle type="target" position={Position.Left} className="w-2 h-2 !bg-purple-500" />
    <div className="flex items-center">
      <span className="mr-2">🟪</span>
      <div className="text-sm font-bold text-purple-900">{data.label}</div>
    </div>
    <div className="text-[10px] text-purple-400 mt-1 text-right">💡 ダブルクリックで中へ</div>
    <Handle type="source" position={Position.Right} className="w-2 h-2 !bg-purple-500" />
  </div>
);

const GatewayNode = ({ data }: any) => (
  <div className="w-16 h-16 bg-amber-100 border-2 border-amber-500 shadow-md rotate-45 relative flex items-center justify-center">
    <Handle type="target" position={Position.Left} className="!bg-amber-500 -left-1" style={{ transform: 'rotate(-45deg)' }} />
    <div className="-rotate-45 text-center flex flex-col items-center">
      <span className="text-sm">🔶</span>
      <div className="text-[10px] font-bold truncate max-w-[50px]">{data.label}</div>
    </div>
    <Handle type="source" position={Position.Right} id="right" className="!bg-amber-500 -right-1" style={{ transform: 'rotate(-45deg)' }} />
    <Handle type="source" position={Position.Bottom} id="bottom" className="!bg-amber-500 -bottom-1" style={{ transform: 'rotate(-45deg)' }} />
  </div>
);

const nodeTypes = {
  task: TaskNode,
  pert: PertNode,
  gateway: GatewayNode,
};

// 拡張したノード/エッジ型の定義（layerId を持たせる）
type CustomNode = Node & { data: { label: string; layerId: string } };
type CustomEdge = Edge & { data?: { layerId: string } };

// ==========================================
// 2. メインコンポーネント（本体）
// ==========================================
function PertFlowContent() {
  // 全データの一元管理
  const [allNodes, setAllNodes] = useState<CustomNode[]>([]);
  const [allEdges, setAllEdges] = useState<CustomEdge[]>([]);
  
  // 現在どの階層（レイヤー）を見ているか (初期値はトップレベルの "root")
  const [currentLayerId, setCurrentLayerId] = useState<string>('root');
  // パンくずリスト用の階層履歴（[{ id: "root", name: "トップ" }, ...]）
  const [layerHistory, setLayerHistory] = useState<{ id: string; name: string }[]>([
    { id: 'root', name: '全工程トップ' }
  ]);

  const [selectedNode, setSelectedNode] = useState<CustomNode | null>(null);
  const { screenToFlowPosition } = useReactFlow();
  const idCounter = useRef(0);

  // 【重要】現在のレイヤーに所属するノード/エッジだけをフィルターして React Flow に渡す
  const displayNodes = useMemo(() => allNodes.filter(n => n.data.layerId === currentLayerId), [allNodes, currentLayerId]);
  const displayEdges = useMemo(() => allEdges.filter(e => e.data?.layerId === currentLayerId), [allEdges, currentLayerId]);

  // React Flow側での変更（移動など）を全体データに同期する
  const onNodesChange = useCallback((changes: any) => {
    setAllNodes((nds) => {
      // displayNodesに対する変更を受け取り、allNodes全体を更新する
      const updated = [...nds];
      changes.forEach((change: any) => {
        if (change.type === 'position' && change.position) {
          const node = updated.find(n => n.id === change.id);
          if (node) node.position = change.position;
        }
        if (change.type === 'remove') {
          const index = updated.findIndex(n => n.id === change.id);
          if (index !== -1) updated.splice(index, 1);
        }
      });
      return updated;
    });
  }, []);

  const onEdgesChange = useCallback((changes: any) => {
    setAllEdges((eds) => {
      const updated = [...eds];
      changes.forEach((change: any) => {
        if (change.type === 'remove') {
          const index = updated.findIndex(e => e.id === change.id);
          if (index !== -1) updated.splice(index, 1);
        }
      });
      return updated;
    });
  }, []);

  // 線をつなぐ（現在のレイヤーIDをエッジに刻印する）
  const onConnect = useCallback(
    (params: Connection) => setAllEdges((eds) => addEdge({ ...params, animated: true, data: { layerId: currentLayerId } }, eds) as CustomEdge[]),
    [currentLayerId]
  );

  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedNode(node as CustomNode);
  }, []);

  // 【新機能】ノードをダブルクリックした時の処理（ドリルイン）
  const onNodeDoubleClick = useCallback((_: React.MouseEvent, node: Node) => {
    if (node.type === 'pert') {
      const targetLayerId = node.id;
      const targetLayerName = node.data.label as string;

      setCurrentLayerId(targetLayerId);
      setLayerHistory((prev) => [...prev, { id: targetLayerId, name: targetLayerName }]);
      setSelectedNode(null); // 詳細選択をリセット
    }
  }, []);

  // 【新機能】パンくずリストをクリックして上の階層に戻る処理（ドリルアウト）
  const handleBreadcrumbClick = (layerId: string, index: number) => {
    setCurrentLayerId(layerId);
    setLayerHistory((prev) => prev.slice(0, index + 1));
    setSelectedNode(null);
  };

  const onDragStart = (event: React.DragEvent, nodeType: string) => {
    event.dataTransfer.setData('application/reactflow', nodeType);
    event.dataTransfer.effectAllowed = 'move';
  };

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  // ノードドロップ（現在のレイヤーIDをノードに刻印する）
  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData('application/reactflow');
      if (!type) return;

      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });

      idCounter.current += 1;
      const newNode: CustomNode = {
        id: `node_${idCounter.current}`,
        type,
        position,
        data: { 
          label: `新規${type === 'task' ? 'タスク' : type === 'pert' ? 'PERT' : '分岐'}`,
          layerId: currentLayerId // ここが肝！
        },
      };

      setAllNodes((nds) => nds.concat(newNode));
    },
    [screenToFlowPosition, currentLayerId]
  );

  return (
    <div className="flex h-screen w-screen bg-slate-50 text-slate-800">
      
      {/* 1. 左サイドバー */}
      <aside className="w-64 bg-white border-r border-slate-200 p-4 flex flex-col gap-4 select-none">
        <h2 className="font-bold text-lg border-b pb-2">コンポーネント</h2>
        <div draggable onDragStart={(e) => onDragStart(e, 'task')} className="p-3 bg-blue-50 border border-blue-200 rounded cursor-grab active:cursor-grabbing hover:bg-blue-100 transition flex items-center gap-2 font-medium">
          <span>🟩</span> タスクノード
        </div>
        <div draggable onDragStart={(e) => onDragStart(e, 'pert')} className="p-3 bg-purple-50 border border-purple-200 rounded cursor-grab active:cursor-grabbing hover:bg-purple-100 transition flex items-center gap-2 font-medium">
          <span>🟪</span> PERT (ネスト)
        </div>
        <div draggable onDragStart={(e) => onDragStart(e, 'gateway')} className="p-3 bg-amber-50 border border-amber-200 rounded cursor-grab active:cursor-grabbing hover:bg-amber-100 transition flex items-center gap-2 font-medium">
          <span>🔶</span> 条件分岐
        </div>
      </aside>

      {/* 2. メインエリア */}
      <main className="flex-1 h-full relative flex flex-col">
        
        {/* 【新UI】パンくずリストナビゲーション */}
        <div className="bg-white border-b border-slate-200 px-6 py-3 flex items-center gap-2 text-sm font-medium shadow-sm">
          <span className="text-slate-400">現在位置:</span>
          {layerHistory.map((layer, index) => (
            <React.Fragment key={layer.id}>
              {index > 0 && <span className="text-slate-300">/</span>}
              <button
                onClick={() => handleBreadcrumbClick(layer.id, index)}
                className={`hover:text-blue-600 transition px-2 py-1 rounded ${
                  index === layerHistory.length - 1 ? 'text-blue-600 bg-blue-50 font-bold' : 'text-slate-600'
                }`}
                disabled={index === layerHistory.length - 1}
              >
                {layer.name}
              </button>
            </React.Fragment>
          ))}
        </div>

        {/* キャンバス本体 */}
        <div className="flex-1 w-full h-full relative">
          <ReactFlow
            nodes={displayNodes}
            edges={displayEdges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick}
            onNodeDoubleClick={onNodeDoubleClick} // ダブルクリックイベントを登録
            onDragOver={onDragOver}
            onDrop={onDrop}
            fitView
          >
            <Controls />
            <MiniMap />
            <Background gap={12} size={1} />
          </ReactFlow>
        </div>
      </main>

      {/* 3. 右サイドバー */}
      <aside className="w-80 bg-white border-l border-slate-200 p-4 flex flex-col gap-4">
        <h2 className="font-bold text-lg border-b pb-2">ノード詳細</h2>
        {selectedNode ? (
          <div className="flex flex-col gap-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">ノード種別</label>
              <span className="text-xs uppercase px-2 py-1 rounded bg-slate-100 font-bold text-slate-600">
                {selectedNode.type}
              </span>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">ラベル名</label>
              <input 
                type="text" 
                value={selectedNode.data.label} 
                onChange={(e) => {
                  const targetId = selectedNode.id;
                  const newLabel = e.target.value;
                  setAllNodes((nds) =>
                    nds.map((n) => (n.id === targetId ? { ...n, data: { ...n.data, label: newLabel } } : n))
                  );
                  setSelectedNode((prev) => prev ? { ...prev, data: { ...prev.data, label: newLabel } } : null);
                }}
                className="w-full border border-slate-300 rounded p-2 text-sm focus:outline-blue-500"
              />
            </div>
          </div>
        ) : (
          <p className="text-slate-400 text-sm">キャンバス上のノードを選択（またはPERTノードをダブルクリックして中へ移動）してください。</p>
        )}
      </aside>

    </div>
  );
}

export default function PertTodoApp() {
  return (
    <ReactFlowProvider>
      <PertFlowContent />
    </ReactFlowProvider>
  );
}