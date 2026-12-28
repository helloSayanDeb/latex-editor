'use client';

const QUICK_PROMPTS = [
  'Fix LaTeX Error',
  'Format as Equation',
  'CircuiTikZ Circuit',
  'Improve Tone',
];

export function PromptCarousel({ onSelect }: { onSelect: (prompt: string) => void }) {
  return (
    <div className="assist-prompt-carousel" aria-label="Quick prompts">
      <div className="assist-prompt-track">
        {QUICK_PROMPTS.map(prompt => (
          <button
            key={prompt}
            type="button"
            className="assist-prompt-chip"
            onClick={() => onSelect(prompt)}
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
