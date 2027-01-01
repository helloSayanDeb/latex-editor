'use client';

import React, { useState } from 'react';
import { Sigma, Search } from 'lucide-react';
import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';

interface SymbolPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertSymbol: (symbolCode: string) => void;
}

interface SymbolCategory {
  name: string;
  items: { latex: string; display: string }[];
}

const SYMBOL_CATEGORIES: SymbolCategory[] = [
  {
    name: 'Greek',
    items: [
      { latex: '\\alpha', display: 'α' },
      { latex: '\\beta', display: 'β' },
      { latex: '\\gamma', display: 'γ' },
      { latex: '\\delta', display: 'δ' },
      { latex: '\\epsilon', display: 'ε' },
      { latex: '\\zeta', display: 'ζ' },
      { latex: '\\eta', display: 'η' },
      { latex: '\\theta', display: 'θ' },
      { latex: '\\lambda', display: 'λ' },
      { latex: '\\mu', display: 'μ' },
      { latex: '\\pi', display: 'π' },
      { latex: '\\rho', display: 'ρ' },
      { latex: '\\sigma', display: 'σ' },
      { latex: '\\tau', display: 'τ' },
      { latex: '\\phi', display: 'φ' },
      { latex: '\\psi', display: 'ψ' },
      { latex: '\\omega', display: 'ω' },
      { latex: '\\Gamma', display: 'Γ' },
      { latex: '\\Delta', display: 'Δ' },
      { latex: '\\Theta', display: 'Θ' },
      { latex: '\\Lambda', display: 'Λ' },
      { latex: '\\Sigma', display: 'Σ' },
      { latex: '\\Phi', display: 'Φ' },
      { latex: '\\Psi', display: 'Ψ' },
      { latex: '\\Omega', display: 'Ω' },
    ],
  },
  {
    name: 'Calculus',
    items: [
      { latex: '\\int_{a}^{b}', display: '∫' },
      { latex: '\\iint', display: '∬' },
      { latex: '\\oint', display: '∮' },
      { latex: '\\sum_{i=1}^{n}', display: '∑' },
      { latex: '\\prod_{i=1}^{n}', display: '∏' },
      { latex: '\\partial', display: '∂' },
      { latex: '\\nabla', display: '∇' },
      { latex: '\\infty', display: '∞' },
      { latex: '\\lim_{x \\to 0}', display: 'lim' },
      { latex: '\\frac{df}{dx}', display: 'df/dx' },
      { latex: '\\sqrt{x}', display: '√' },
      { latex: '\\pm', display: '±' },
      { latex: '\\times', display: '×' },
      { latex: '\\div', display: '÷' },
      { latex: '\\cdot', display: '·' },
    ],
  },
  {
    name: 'Relations',
    items: [
      { latex: '\\leq', display: '≤' },
      { latex: '\\geq', display: '≥' },
      { latex: '\\neq', display: '≠' },
      { latex: '\\approx', display: '≈' },
      { latex: '\\equiv', display: '≡' },
      { latex: '\\in', display: '∈' },
      { latex: '\\notin', display: '∉' },
      { latex: '\\subset', display: '⊂' },
      { latex: '\\subseteq', display: '⊆' },
      { latex: '\\cup', display: '∪' },
      { latex: '\\cap', display: '∩' },
      { latex: '\\forall', display: '∀' },
      { latex: '\\exists', display: '∃' },
      { latex: '\\Rightarrow', display: '⇒' },
      { latex: '\\Leftrightarrow', display: '⇔' },
      { latex: '\\to', display: '→' },
    ],
  },
  {
    name: 'CircuiTikZ',
    items: [
      { latex: 'to[R, l=$R$]', display: 'Resistor' },
      { latex: 'to[C, l=$C$]', display: 'Capacitor' },
      { latex: 'to[L, l=$L$]', display: 'Inductor' },
      { latex: 'to[V, v=$V$]', display: 'Voltage' },
      { latex: 'to[I, i=$I$]', display: 'Current' },
      { latex: 'to[diode]', display: 'Diode' },
      { latex: 'to[ground]', display: 'Ground' },
      { latex: 'node[op amp] {}', display: 'Op-Amp' },
      { latex: 'node[nmos] {}', display: 'NMOS' },
      { latex: 'node[pmos] {}', display: 'PMOS' },
    ],
  },
];

export const SymbolPalette: React.FC<SymbolPaletteProps> = ({
  isOpen,
  onClose,
  onInsertSymbol,
}) => {
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState(SYMBOL_CATEGORIES[0].name);
  const panelRef = usePanelFocus<HTMLDivElement>(isOpen, onClose);
  const backdropDismiss = useBackdropDismiss(onClose);

  if (!isOpen) return null;

  return (
    <div className="vq-modal-backdrop select-none" {...backdropDismiss}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="LaTeX Symbol Palette"
        className="vq-modal-sheet flex flex-col w-full max-w-xl overflow-hidden"
        style={{ maxHeight: '85vh' }}
      >
        <div className="vq-win-chrome">
          <button type="button" onClick={onClose} className="vq-win-dot is-close" aria-label="Close symbol palette" title="Close" />
        </div>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="vq-modal-head-leading">
            <div className="flex items-center gap-2.5">
              <div className="vq-modal-icon-badge">
                <Sigma size={16} />
              </div>
              <h2 className="text-sm font-bold text-white">LaTeX Symbol Palette</h2>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="p-3 border-b border-white/5 relative">
          <Search size={14} className="absolute left-6 top-5 text-slate-400 pointer-events-none" />
          <input
            id="symbol-palette-search"
            name="symbolSearch"
            aria-label="Search symbol by name or command"
            type="text"
            placeholder="Search symbol by name or command..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="input-dark w-full pl-8 text-xs"
          />
        </div>

        {/* Category Tabs */}
        {!search && (
          <div className="vq-symbol-tabs flex flex-wrap items-center gap-1.5 px-4 border-b border-white/5 text-xs">
            {SYMBOL_CATEGORIES.map(cat => (
              <button
                type="button"
                key={cat.name}
                aria-pressed={activeTab === cat.name}
                onClick={() => setActiveTab(cat.name)}
                className={`vq-symbol-tab ${activeTab === cat.name ? 'is-active' : ''}`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}

        {/* Grid of symbols */}
        <div className="flex-1 overflow-y-auto p-4 max-h-96">
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {SYMBOL_CATEGORIES.filter(cat => (search ? true : cat.name === activeTab))
              .flatMap(cat => cat.items)
              .filter(item =>
                search
                  ? item.latex.toLowerCase().includes(search.toLowerCase()) ||
                    item.display.toLowerCase().includes(search.toLowerCase())
                  : true
              )
              .map((sym, idx) => (
                <button
                  type="button"
                  key={idx}
                  onClick={() => {
                    onInsertSymbol(sym.latex);
                    onClose();
                  }}
                  className="vq-symbol-btn group"
                  title={`Insert: ${sym.latex}`}
                >
                  <span className="text-base text-white group-hover:scale-110 transition-transform font-serif">
                    {sym.display}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 truncate max-w-full mt-1">
                    {sym.latex}
                  </span>
                </button>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
