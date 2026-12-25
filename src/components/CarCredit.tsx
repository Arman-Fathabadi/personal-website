import page from './Page.module.css';

/** The licence of the silver car asks for this wherever it is shown. */
export default function CarCredit() {
  return (
    <p className={page.credit}>
      Silver car: changed from{' '}
      <a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept">Car Concept</a> by Eric Chadwick, Darmstadt
      Graphics Group, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
    </p>
  );
}
