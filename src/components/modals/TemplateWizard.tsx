'use client';

import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';
import { useAppDialog } from '../AppDialog';
import { Dropdown } from '../Dropdown';
import { generateTemplate } from '@/lib/templates';
import React, { useState } from 'react';
import { Sparkles, FileText, Cpu, BookOpen, Layers, Check, ArrowRight, ArrowLeft } from 'lucide-react';

interface TemplateWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyTemplate: (latexCode: string) => void;
}

interface TemplateOption {
  id: string;
  name: string;
  description: string;
  docClass: string;
  defaultPackages: string[];
  icon: React.ReactNode;
}

const TEMPLATE_OPTIONS: TemplateOption[] = [
  {
    id: 'article',
    name: 'Research Article (IEEE / ACM / arXiv)',
    description: 'Two-column or single-column scientific publication with abstract, math, and references.',
    docClass: 'article',
    defaultPackages: ['amsmath', 'amssymb', 'graphicx', 'booktabs', 'hyperref', 'cite'],
    icon: <FileText size={18} />,
  },
  {
    id: 'circuit',
    name: 'CircuiTikZ Schematic & Engineering',
    description: 'Hardware schematics, electrical circuits, RLC networks, and block diagrams.',
    docClass: 'article',
    defaultPackages: ['amsmath', 'circuitikz', 'graphicx', 'siunitx'],
    icon: <Cpu size={18} />,
  },
  {
    id: 'math',
    name: 'Pure Mathematics & Theorems',
    description: 'Theorems, lemmas, proofs, complex integrals, and linear algebra matrices.',
    docClass: 'article',
    defaultPackages: ['amsmath', 'amssymb', 'amsthm', 'mathtools'],
    icon: <Sparkles size={18} />,
  },
  {
    id: 'exam',
    name: 'Exam & Assignment Worksheet',
    description: 'Numbered questions, point values, solution spaces, and academic headers.',
    docClass: 'exam',
    defaultPackages: ['amsmath', 'amssymb', 'geometry'],
    icon: <BookOpen size={18} />,
  },
  {
    id: 'beamer',
    name: 'Beamer Presentation Slides',
    description: 'Modern conference slides with Metropolis / Madrid dark-ready theme.',
    docClass: 'beamer',
    defaultPackages: ['amsmath', 'graphicx', 'booktabs'],
    icon: <Layers size={18} />,
  },
  {
    id: 'minimal',
    name: 'Minimal Blank Template',
    description: 'Ultra-fast clean starting point with essential formatting only.',
    docClass: 'article',
    defaultPackages: ['amsmath', 'geometry'],
    icon: <FileText size={18} />,
  },
];

export const TemplateWizard: React.FC<TemplateWizardProps> = ({
  isOpen,
  onClose,
  onApplyTemplate,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateOption>(TEMPLATE_OPTIONS[0]);

  // Form configuration
  const [title, setTitle] = useState('Quantum Coherence in Superconducting Circuits');
  const [author, setAuthor] = useState('Alex Vance, Gordon Freeman');
  const [fontSize, setFontSize] = useState('11pt');
  const [margin, setMargin] = useState('0.85in');
  const [selectedPackages, setSelectedPackages] = useState<string[]>(TEMPLATE_OPTIONS[0].defaultPackages);
  const [sections, setSections] = useState<string>('Introduction, Methodology, Experiments, Discussion, Conclusion');
  const [dirty, setDirty] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { choose, dialog, isOpen: dialogOpen } = useAppDialog();

  const generateLatex = () => generateTemplate({ docClass: selectedTemplate.docClass, templateId: selectedTemplate.id, title, author, fontSize, margin, selectedPackages, sections });

  const handleFinish = () => {
    const finalCode = generateLatex();
    onApplyTemplate(finalCode);
    setDirty(false);
    setStep(1);
    onClose();
  };

  const attemptClose = async () => {
    if (confirming || dialogOpen) return;
    if (!dirty && step === 1) {
      onClose();
      return;
    }
    setConfirming(true);
    try {
      const choice = await choose({
        title: 'Discard template setup?',
        message: 'You have unsaved configuration in the Template Wizard. Create the document or discard before closing?',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
          ...(step >= 2 ? [{ id: 'save', label: 'Create & close', variant: 'primary' as const }] : []),
        ],
      });
      if (choice === 'discard') {
        setDirty(false);
        setStep(1);
        onClose();
      } else if (choice === 'save') {
        handleFinish();
      }
    } finally {
      setConfirming(false);
    }
  };

  const panel = usePanelFocus<HTMLDivElement>(isOpen, () => { void attemptClose(); }, confirming || dialogOpen);
  const backdropDismiss = useBackdropDismiss(() => { void attemptClose(); }, confirming || dialogOpen);
  if (!isOpen) return null;

  const handleSelectTemplate = (tmpl: TemplateOption) => {
    setSelectedTemplate(tmpl);
    setSelectedPackages(tmpl.defaultPackages);
    setDirty(true);
    setStep(2);
  };

  const togglePackage = (pkg: string) => {
    setDirty(true);
    setSelectedPackages(prev =>
      prev.includes(pkg) ? prev.filter(p => p !== pkg) : [...prev, pkg]
    );
  };

  return (
    <div className="vq-modal-backdrop" {...backdropDismiss}>
      <div
        role="dialog" aria-modal="true" aria-label="Document Template Wizard" ref={panel}
        className="template-wizard vq-modal-sheet flex flex-col w-full max-w-2xl overflow-hidden"
        style={{ maxHeight: '90vh' }}
      >
        {dialog}
        {/* Top window controls */}
        <div className="vq-win-chrome">
          <button type="button" title="Close template wizard" aria-label="Close template wizard" onClick={() => { void attemptClose(); }} className="vq-win-dot is-close" />
        </div>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="vq-modal-head-leading">
            <div className="flex items-center gap-3">
              <div className="vq-modal-icon-badge">
                <Sparkles size={16} />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Document Template Wizard</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Step {step} of 3: {step === 1 ? 'Select Blueprint' : step === 2 ? 'Configure Details' : 'Review & Create'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {step === 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {TEMPLATE_OPTIONS.map(tmpl => (
                <button
                  type="button"
                  key={tmpl.id}
                  onClick={() => handleSelectTemplate(tmpl)}
                  className={`vq-template-card text-left ${selectedTemplate.id === tmpl.id ? 'is-selected' : ''}`}
                >
                  <div className="flex items-center gap-2.5">
                    {tmpl.icon}
                    <span className="font-semibold text-sm text-white">{tmpl.name}</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {tmpl.description}
                  </p>
                </button>
              ))}
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label htmlFor="template-doc-title" className="flex flex-col gap-1">
                  <span className="text-slate-300 font-semibold">Document Title</span>
                  <input
                    id="template-doc-title"
                    name="templateTitle"
                    type="text"
                    value={title}
                    onChange={e => { setTitle(e.target.value); setDirty(true); }}
                    className="input-dark"
                  />
                </label>
                <label htmlFor="template-doc-author" className="flex flex-col gap-1">
                  <span className="text-slate-300 font-semibold">Author(s)</span>
                  <input
                    id="template-doc-author"
                    name="templateAuthor"
                    type="text"
                    value={author}
                    onChange={e => { setAuthor(e.target.value); setDirty(true); }}
                    className="input-dark"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <Dropdown label="Base font size" value={fontSize} onChange={v => { setFontSize(v); setDirty(true); }} options={[{value:'10pt',label:'10pt · Standard publication'},{value:'11pt',label:'11pt · Modern readable'},{value:'12pt',label:'12pt · Comfort / Thesis'}]}/>
                <Dropdown label="Margins" value={margin} onChange={v => { setMargin(v); setDirty(true); }} options={[{value:'0.75in',label:'Narrow · 0.75 in'},{value:'0.85in',label:'Standard · 0.85 in'},{value:'1.0in',label:'Wide / Thesis · 1.0 in'}]}/>
              </div>

              <label htmlFor="template-doc-sections" className="flex flex-col gap-1">
                <span className="text-slate-300 font-semibold">Section Outline (comma-separated)</span>
                <input
                  id="template-doc-sections"
                  name="templateSections"
                  type="text"
                  value={sections}
                  onChange={e => { setSections(e.target.value); setDirty(true); }}
                  className="input-dark"
                />
              </label>

              <div>
                <span className="text-slate-300 font-semibold block mb-2">Packages to Include</span>
                <div className="flex flex-wrap gap-2">
                  {[
                    'amsmath',
                    'amssymb',
                    'graphicx',
                    'booktabs',
                    'circuitikz',
                    'hyperref',
                    'microtype',
                    'cite',
                    'siunitx',
                    'tikz',
                  ].map(pkg => (
                    <button
                      key={pkg}
                      type="button"
                      onClick={() => togglePackage(pkg)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors border ${
                        selectedPackages.includes(pkg)
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {pkg}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-3">
              <span className="text-xs text-slate-400">
                Generated LaTeX preamble & structure preview:
              </span>
              <pre
                className="p-4 rounded-xl bg-black/60 border border-white/10 font-mono text-xs text-emerald-300 overflow-y-auto"
                style={{ maxHeight: 300 }}
              >
                {generateLatex()}
              </pre>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-white/10">
          {step > 1 ? (
            <button
              onClick={() => setStep((s => (s - 1) as 1 | 2 | 3))}
              className="btn-secondary text-xs"
            >
              <ArrowLeft size={14} />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          {step < 3 ? (
            <button
              onClick={() => setStep((s => (s + 1) as 1 | 2 | 3))}
              className="btn-primary text-xs"
            >
              <span>Next</span>
              <ArrowRight size={14} />
            </button>
          ) : (
            <button onClick={handleFinish} className="btn-primary text-xs">
              <Check size={14} />
              <span>Create Document</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
