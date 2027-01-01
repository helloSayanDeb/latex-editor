'use client';

import React, { useState } from 'react';
import { FilePlus, Upload } from 'lucide-react';
import { validateFilename } from '@/lib/security';
import { useAppDialog } from '../AppDialog';
import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';

interface NewFileModalProps {
  isOpen: boolean;
  existingFiles: string[];
  onClose: () => void;
  onCreateFile: (fileName: string, initialContent?: string) => void;
}

export const NewFileModal: React.FC<NewFileModalProps> = ({
  isOpen,
  existingFiles,
  onClose,
  onCreateFile,
}) => {
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const { choose, dialog, isOpen: dialogOpen } = useAppDialog();
  const dirty = fileName.trim() !== '';

  const createCurrentFile = (): boolean => {
    const cleanName = fileName.trim();
    if (existingFiles.some(name => name.toLowerCase() === cleanName.replace(/\\/g, '/').toLowerCase())) {
      setError('A file with this name already exists. Choose another name.');
      return false;
    }
    if (!cleanName) {
      setError('Please provide a file name');
      return false;
    }

    if (!cleanName.includes('.')) {
      setError('Please include an extension (e.g. .tex, .bib)');
      return false;
    }

    if (!validateFilename(cleanName)) {
      setError('Invalid file extension or name');
      return false;
    }

    onCreateFile(cleanName, cleanName.endsWith('.bib') ? '% Bibliography entries\n' : '% LaTeX file\n');
    setFileName('');
    setError('');
    onClose();
    return true;
  };

  const attemptClose = async () => {
    if (confirming || dialogOpen) return;
    if (!dirty) {
      setError('');
      onClose();
      return;
    }
    setConfirming(true);
    try {
      const choice = await choose({
        title: 'Discard new file draft?',
        message: 'You entered a filename that has not been created yet.',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
          { id: 'save', label: 'Create & close', variant: 'primary' },
        ],
      });
      if (choice === 'discard') {
        setFileName('');
        setError('');
        onClose();
      } else if (choice === 'save') {
        createCurrentFile();
      }
    } finally {
      setConfirming(false);
    }
  };

  const panelRef = usePanelFocus<HTMLDivElement>(isOpen, () => { void attemptClose(); }, confirming || dialogOpen);
  const backdropDismiss = useBackdropDismiss(() => { void attemptClose(); }, confirming || dialogOpen);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createCurrentFile();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (existingFiles.some(name => name.toLowerCase() === file.name.toLowerCase())) {
      setError('A file with this name already exists. Rename it before uploading.');
      e.target.value = '';
      return;
    }

    if (!validateFilename(file.name)) {
      setError(`File type not allowed for: ${file.name}`);
      return;
    }

    const reader = new FileReader();
    const isImageOrPdf = ['.eps', '.png', '.jpg', '.jpeg', '.pdf', '.svg'].some(ext =>
      file.name.toLowerCase().endsWith(ext)
    );

    if (isImageOrPdf) {
      reader.readAsDataURL(file);
      reader.onload = () => {
        onCreateFile(file.name, reader.result as string);
        setFileName('');
        setError('');
        onClose();
      };
    } else {
      reader.readAsText(file);
      reader.onload = () => {
        onCreateFile(file.name, reader.result as string);
        setFileName('');
        setError('');
        onClose();
      };
    }
  };

  return (
    <div className="vq-modal-backdrop select-none" {...backdropDismiss}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Add Project File"
        className="vq-modal-sheet flex flex-col w-full max-w-sm overflow-hidden"
      >
        {dialog}
        <div className="vq-win-chrome">
          <button type="button" onClick={() => { void attemptClose(); }} className="vq-win-dot is-close" aria-label="Close add file" title="Close" />
        </div>
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="vq-modal-head-leading">
            <div className="flex items-center gap-2.5">
              <div className="vq-modal-icon-badge">
                <FilePlus size={16} />
              </div>
              <h2 className="text-sm font-bold text-white">Add Project File</h2>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 text-xs">
          <label htmlFor="new-project-filename" className="flex flex-col gap-1.5">
            <span className="text-slate-300 font-semibold">New File Name</span>
            <input
              id="new-project-filename"
              name="newFileName"
              type="text"
              placeholder="e.g. chapter1.tex, figures.bib"
              value={fileName}
              onChange={e => {
                setFileName(e.target.value);
                setError('');
              }}
              autoFocus
              className="input-dark"
            />
            {error && <span className="text-rose-400 text-[11px]">{error}</span>}
          </label>

          <div className="flex items-center justify-between pt-1">
            <button type="submit" className="btn-primary w-full justify-center">
              Create File
            </button>
          </div>

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-white/10"></div>
            <span className="flex-shrink mx-2 text-[10px] text-slate-500 uppercase tracking-widest">
              or upload
            </span>
            <div className="flex-grow border-t border-white/10"></div>
          </div>

          <label htmlFor="upload-project-file" className="btn-secondary vq-file-upload-label justify-center cursor-pointer">
            <Upload size={14} />
            <span>Upload Image or TeX File</span>
            <input id="upload-project-file" name="uploadProjectFile" type="file" onChange={handleFileUpload} className="sr-only" />
          </label>
        </form>
      </div>
    </div>
  );
};
