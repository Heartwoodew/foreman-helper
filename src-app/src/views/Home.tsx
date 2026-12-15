import { useHeading } from '../heading-context.tsx';
import { projectSite } from '../lib/projects.ts';
import { useAppState } from '../state-context.tsx';
import { useCurrentProject } from '../use-project.ts';
import { WeatherCard } from './WeatherCard.tsx';

export function Home() {
  const { state } = useAppState();
  const { project } = useCurrentProject();
  const pose = useHeading();
  const firstName = state.settings.name.split(' ')[0] || 'Alex';
  const art = import.meta.env.BASE_URL;
  return (
    <div className="home-fill">
      <h1 className="home-when">On site · {firstName}</h1>
      <div className="home-tiles">
        <a className="home-tile primary" href="#/projects">
          <img src={`${art}ui/icons/home-96.png`} alt="" />
          Job
          <small>{project.name || 'Pick a job'}</small>
        </a>
        <button type="button" className="home-tile" onClick={pose.openWizard}>
          <img src={`${art}ui/icons/map-96.png`} alt="" />
          Calibrate
          <small>{pose.quality === 'none' ? 'No calibration yet' : 'Ready'}</small>
        </button>
        <a className="home-tile" href="#/project">
          <img src={`${art}ui/icons/map-96.png`} alt="" />
          Map
        </a>
        <a className="home-tile" href="#/logs/diary/work">
          <img src={`${art}ui/icons/work-96.png`} alt="" />
          Work
        </a>
      </div>
      <WeatherCard site={projectSite(project)} compact />
    </div>
  );
}
