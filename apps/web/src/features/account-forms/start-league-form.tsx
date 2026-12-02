// "Start a league" on the account page (step 2.289, T-923): a plain form, drawn by the
// server, that works with scripts off. Its words come from the page (message files); what was
// typed comes back after a refusal, with each problem said above the form.
export type StartLeagueWords = {
  readonly heading: string;
  readonly help: string;
  readonly name: string;
  readonly shortName: string;
  readonly shortNameHelp: string;
  readonly timeZone: string;
  readonly timeZoneChoose: string;
  readonly timeZoneCommon: string;
  readonly timeZoneAll: string;
  readonly submit: string;
};

export function StartLeagueForm({
  action,
  words,
  problems,
  typed,
  commonTimeZones,
  allTimeZones,
}: {
  readonly action: (form: FormData) => Promise<void>;
  readonly words: StartLeagueWords;
  readonly problems: readonly string[];
  readonly typed: { readonly name: string; readonly shortName: string; readonly timeZone: string };
  /** The usual zones, offered first (core's fixed list, T-923). */
  readonly commonTimeZones: readonly string[];
  readonly allTimeZones: readonly string[];
}) {
  return (
    <section
      className="ui-apart account-start"
      id="start-league"
      aria-labelledby="start-league-heading"
    >
      <h2 id="start-league-heading">{words.heading}</h2>
      <p>{words.help}</p>
      {problems.length === 0 ? null : (
        <ul className="ui-problem" role="alert" data-start-league-problems="">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <form action={action} method="post" data-start-league="">
        <label>
          {words.name}
          <input name="name" required maxLength={120} defaultValue={typed.name} />
        </label>
        <label>
          {words.shortName}
          <input
            name="shortName"
            maxLength={40}
            defaultValue={typed.shortName}
            aria-describedby="start-league-short-name-help"
          />
        </label>
        <p id="start-league-short-name-help" className="ui-hint">
          {words.shortNameHelp}
        </p>
        <label>
          {words.timeZone}
          <select name="timeZone" required defaultValue={typed.timeZone}>
            <option value="">{words.timeZoneChoose}</option>
            <optgroup label={words.timeZoneCommon}>
              {commonTimeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </optgroup>
            <optgroup label={words.timeZoneAll}>
              {allTimeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <button className="ui-button" type="submit">
          {words.submit}
        </button>
      </form>
    </section>
  );
}
