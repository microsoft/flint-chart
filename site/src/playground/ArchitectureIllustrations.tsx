import { CompilationProcessIllustration } from './CompilationProcessIllustration';
import { IllustrationPageHeader } from './IllustrationPageHeader';
import { InteractionArchitectureIllustration } from './InteractionArchitectureIllustration';
import { PlotShapeIllustration } from './PlotShapeIllustration';
import './architecture-illustrations.css';

export function ArchitectureIllustrations() {
  return (
    <div className="dev-page architecture-page">
      <IllustrationPageHeader active="diagrams" />

      <section className="architecture-section" aria-label="Compilation architecture">
        <CompilationProcessIllustration />
      </section>

      <section className="architecture-section" aria-label="Interaction architecture">
        <InteractionArchitectureIllustration />
      </section>

      <section className="architecture-section" aria-label="Plot shape">
        <PlotShapeIllustration />
      </section>
    </div>
  );
}