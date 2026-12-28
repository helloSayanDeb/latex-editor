import React from 'react';

export function Logo({ className = '', size = 'md' }: { className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const dimension = size === 'sm' ? 28 : size === 'lg' ? 46 : 36;
  return <div className={`logo-container flex items-center gap-2.5 ${className}`}>
    <svg role="img" aria-label="Vezquill quill" viewBox="0 0 64 64" width={dimension} height={dimension} style={{flex:'none',color:'var(--accent,#e9bc82)'}}><rect x="1" y="1" width="62" height="62" rx="17" fill="#1d1d1e" stroke="var(--border-accent,#66523e)" strokeWidth={2}/><path d="M12 22l11 28 10-16C47 35 53 19 54 10 38 11 25 19 26 34l-3 6-6-18z" fill="currentColor"/><path d="M25 39q9-16 23-23" fill="none" stroke="#1d1d1e" strokeWidth={2}/></svg>
    <div>
      <div className="flex items-center gap-2"><span className="logo-brand-text text-lg font-bold">Vez<span style={{ color: 'var(--accent-text)' }}>quill</span></span><span className="brand-local">LOCAL</span></div>
      <div className="brand-caption">A space for better papers</div>
    </div>
  </div>;
}
