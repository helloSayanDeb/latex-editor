// Each contour follows a leaf from its binding to its outer edge.
export function PaperStudy() {
  return <svg className="paper-study" viewBox="0 0 400 152" fill="none" stroke="currentColor" aria-hidden="true">
    <g opacity=".35" strokeWidth=".8">
      <path d="M6 130H394M200 4V148M32 28V140M368 28V140" strokeDasharray="3 5"/>
      <path d="M26 130h12m-6-6v12m330-6h12m-6-6v12M195 13h10"/>
    </g>
    {[1,-1].map(side => <g key={side} transform={side===1 ? undefined : 'translate(400 0) scale(-1 1)'}>
      {Array.from({length: 19}, (_,i) => {
        const t = i / 18;
        return <path key={i} pathLength="1" opacity={0.95 - t * .58}
          d={`M200 ${116+14*t} C${228+30*t} ${25+104*t} ${286+32*t} ${70+54*t} ${325+43*t} ${16+88*t}`}/>;
      })}
      <path d="M200 135Q290 111 378 112" strokeWidth="2"/>
    </g>)}
    <circle cx="200" cy="130" r="3" fill="currentColor"/>
  </svg>;
}
