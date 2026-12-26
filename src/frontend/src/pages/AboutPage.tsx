import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { NavBar } from '../components/NavBar';
import { actionsService } from '../services/actionsService';
import { ActionStats } from '../types/Action';

export const AboutPage: React.FC = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState<ActionStats | null>(null);
  const [statsError, setStatsError] = useState(false);
  const archivedCount = stats?.archived ?? null;
  const examples = stats?.exampleActions;
  const implementations = stats?.exampleImplementations;

  useEffect(() => {
    actionsService.fetchStats()
      .then(setStats)
      .catch(() => setStatsError(true));
  }, []);

  return (
    <div className="app">
      <div className="header">
        <NavBar />
        <h1>Alternative GitHub Actions Marketplace</h1>
        <p>About this project</p>
      </div>

      <div style={{ marginBottom: 16 }}>
        <button
          type="button"
          onClick={() => navigate('/')}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--c-primary)',
            cursor: 'pointer',
            fontSize: 14,
            padding: '4px 0'
          }}
        >
          ← Back to marketplace
        </button>
      </div>

      <div className="status-card">
        <h2 className="status-card-title">🤔 Why this exists</h2>
        <p className="status-explanation">
          The official GitHub Marketplace is great for discovering Actions, but it is missing
          some useful information and default filtering. This site is an alternative view on
          top of the same public data, adding details like action type (Node/JavaScript, Docker,
          Composite), release history, and dependents count, plus search and filtering that make
          it easier to find the Action you need.
        </p>
        <p className="status-explanation" style={{ marginTop: 8 }}>
          By default the overview <strong>hides archived repositories</strong>
          {archivedCount !== null ? ` (currently ${archivedCount.toLocaleString()} of them)` : ''}, so
          you're not pointed at Actions whose source repo has been shut down — you can still opt
          in and show or filter to only archived ones if you want to see them.
        </p>
        <p className="status-explanation" style={{ marginTop: 8 }}>
          We also surface signals that help you judge whether an Action is trustworthy and
          well maintained, such as <strong>repo activity</strong> (based on dependents count and
          how recently the repo was updated) and its{' '}
          <a href="https://openssf.org/" target="_blank" rel="noopener noreferrer">
            OpenSSF
          </a>{' '}
          Scorecard score, so you can filter out Actions that look abandoned or risky.
        </p>
        <p className="status-explanation" style={{ marginTop: 8 }}>
          Used by counts are periodically collected from GitHub's repository dependents page
          and may be stale or unavailable. Unknown is not zero. Sorting by used by does not
          filter results; the low usage &amp; stale filter only
          classifies actions with a known count and a known update date.
        </p>
      </div>

      <div className="status-card">
        <h2 className="status-card-title">Hello World and template candidates</h2>
        {examples ? (
          <>
            <p className="status-explanation">
              <strong>{examples.candidates.toLocaleString()} metadata candidates</strong> among{' '}
              {stats?.total.toLocaleString()} stored Actions, including archived repositories.
              These are not confirmed copies or a count of Actions that only greet someone.
            </p>
            <ul className="status-explanation" style={{ marginTop: 8, paddingLeft: 20 }}>
              <li>Hello World description indicators: <strong>{examples.helloWorldCandidates.toLocaleString()}</strong></li>
              <li>Unchanged template description: <strong>{examples.templateCandidates.toLocaleString()}</strong></li>
              <li>Non-empty descriptions checked: <strong>{examples.withDescription.toLocaleString()}</strong></li>
              <li>Missing descriptions (unknown): <strong>{examples.withoutDescription.toLocaleString()}</strong></li>
            </ul>
          </>
        ) : (
          <p className="status-explanation" role={statsError ? 'alert' : undefined}>
            {statsError
              ? 'Example metrics could not be loaded.'
              : stats
                ? 'Example metrics are not available in the current stats cache yet; they appear after the scheduled stats refresh.'
                : 'Loading example metrics...'}
          </p>
        )}
        <p className="status-explanation" style={{ marginTop: 8 }}>
          Method: description-v1 checks the stored <code>action.yml</code> / <code>action.yaml</code>{' '}
          description for the words "hello world" (allowing greeting punctuation), or an exact
          match to "Greet someone and record the time" from GitHub's{' '}
          <a href="https://github.com/actions/hello-world-docker-action">Docker</a> and{' '}
          <a href="https://github.com/actions/hello-world-javascript-action">JavaScript</a> examples.
          The template indicator matches "Provide a description here" from the{' '}
          <a href="https://github.com/actions/typescript-action">TypeScript</a> and{' '}
          <a href="https://github.com/actions/javascript-action">JavaScript</a> templates.
          Matching ignores case, repeated whitespace, and trailing periods or exclamation marks.
        </p>
        <p className="status-explanation" style={{ marginTop: 8 }}>
          Descriptions can mention an example while implementing something useful, and copied
          Actions can change their descriptions. Non-matches are not proof of original code.
          Source-inspection counts are shown separately below. No source code is executed
          or compared for this description metric, and no Actions are hidden by it.
        </p>
      </div>

      <div className="status-card">
        <h2 className="status-card-title">Example implementation source inspection</h2>
        {implementations ? (
          <ul className="status-explanation" style={{ paddingLeft: 20 }}>
            <li>Matched pinned examples: <strong>{implementations.match.toLocaleString()}</strong></li>
            <li>Inspected non-matches: <strong>{implementations.inspected_nonmatch.toLocaleString()}</strong></li>
            <li>Unknown inspection results: <strong>{implementations.unknown.toLocaleString()}</strong></li>
            <li>Uninspected (no observation): <strong>{implementations.uninspected.toLocaleString()}</strong></li>
          </ul>
        ) : (
          <p className="status-explanation">
            {statsError
              ? 'Source-inspection metrics could not be loaded.'
              : stats
                ? 'Source-inspection coverage is unavailable in this stats cache until its next refresh.'
                : 'Loading source-inspection coverage...'}
          </p>
        )}
        <p className="status-explanation" style={{ marginTop: 8 }}>
          Version 1 compares upstream default-branch files against pinned Node 24 builds of{' '}
          <a href="https://github.com/actions/typescript-action/blob/57b9acc0d972b482f0db345fa09703f3612fda95/dist/index.js">the TypeScript template</a>{' '}
          and{' '}
          <a href="https://github.com/actions/javascript-action/blob/1fead38ed9c0cc1cee241ecea2e5b3e28772eab6/dist/index.js">the JavaScript template</a>,
          plus the{' '}
          <a href="https://github.com/actions/hello-world-docker-action/tree/8bcd8e1af3c095561f1043123848fc8b2db0f189">Docker Hello World example</a>{' '}
          (Dockerfile and exact entrypoint.sh blob). A match is limited to those checked files;
          it is not proof that the whole repository is an unchanged copy.
        </p>
        <p className="status-explanation" style={{ marginTop: 8 }}>
          These are stored observations and may be stale. They do not inspect published releases
          or guarantee that a mirror has the same commit. Non-matches are only relative to the
          supported pinned references, not proof of original code. Unsupported runtimes, paths,
          hook-bearing definitions, invalid observations, and failed checks are unknown;
          no observation means uninspected. Coverage includes archived repositories and is
          not extrapolated to uninspected Actions or to the entire Marketplace.
        </p>
      </div>

      <div className="status-card">
        <h2 className="status-card-title">⚙️ How the data is gathered</h2>
        <p className="status-explanation">
          A scheduled pipeline crawls public GitHub repositories that publish an Action
          (identified by an <code>action.yml</code> / <code>action.yaml</code> file), reads their
          metadata, and uploads it to this site's backend. The pipeline runs on a recurring
          schedule and re-uploads the <strong>most recently updated repos first</strong>, so
          actively maintained Actions are refreshed more often than stable ones.
        </p>
        <p className="status-explanation" style={{ marginTop: 8 }}>
          Only publicly available repository metadata is collected — things like the owner,
          name, description, release/tag info, and action type. No private data or credentials
          are gathered. Security-sensitive signals (e.g. vulnerability or Dependabot status) are
          intentionally kept out of this public UI.
        </p>
        <p className="status-explanation" style={{ marginTop: 8 }}>
          Want to see how fresh the data currently is?{' '}
          <a href="/status">Check the data status page →</a>
        </p>
      </div>

      <div className="status-card">
        <h2 className="status-card-title">🏗️ Architecture</h2>
        <p className="status-explanation">
          The site is built to run at low cost on Azure:
        </p>
        <ul className="status-explanation" style={{ marginTop: 8, paddingLeft: 20 }}>
          <li><strong>Azure Static Web Apps</strong> (Free tier) hosts this frontend.</li>
          <li><strong>Azure Functions</strong> (Consumption plan) serves the backend API.</li>
          <li><strong>Azure Table Storage</strong> stores the Action metadata.</li>
        </ul>
      </div>

      <div className="status-card">
        <h2 className="status-card-title">📦 Source code</h2>
        <p className="status-explanation">
          This entire project — frontend, backend, and data pipeline — is open source.
        </p>
        <p className="status-explanation" style={{ marginTop: 8 }}>
          <a
            href="https://github.com/devops-actions/alternative-github-actions-marketplace"
            target="_blank"
            rel="noopener noreferrer"
          >
            View the repository on GitHub ↗
          </a>
        </p>
      </div>
    </div>
  );
};
