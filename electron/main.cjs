const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');

const APP_CONFIG = Object.freeze({
  name: 'Racing Time Clock',
  defaultClub: 'طلائع الجيش',
  trainingCategory: 'Training',
  competitionCategory: 'Competition',
  classificationCompetition: 'Classification',
  autoSeasonStartMonth: 7,
  seasonsEachSideOfCurrent: 5,
  window: Object.freeze({ width: 1100, height: 740, minWidth: 900, minHeight: 600 }),
  defaultSettings: Object.freeze({
    theme: 'System',
    accent: 'Red',
    fullScreen: true,
    seasonId: null,
    seasonAuto: true
  }),
  singleRacerDistances: Object.freeze(['200m']),
  raceDistances: Object.freeze({
    Short: Object.freeze(['100m', '200m', '400m', '500m', '1000m', 'One Lap']),
    Long: Object.freeze(['5K', '10K', '15K'])
  }),
  classificationLimits: Object.freeze({
    '100m': 16,
    onelap: 16,
    '500m': 16,
    '200m': 12,
    '800m': 24,
    '1000m': 24
  }),
  classificationDisplayDistances: Object.freeze(['100m', 'One Lap', '400m', '500m', '200m', '800m', '1000m']),
  ageCategories: Object.freeze([
    Object.freeze({ name: 'Senior', minimumAge: 18 }),
    Object.freeze({ name: 'Junior', minimumAge: 16 }),
    Object.freeze({ name: 'Youth', minimumAge: 14 }),
    Object.freeze({ name: 'Cadet 14', exactAge: 13 }),
    Object.freeze({ name: 'Cadet 13', exactAge: 12 }),
    Object.freeze({ name: 'Cadet 12', exactAge: 11 }),
    Object.freeze({ name: 'Pre-cadet 11', exactAge: 10 }),
    Object.freeze({ name: 'Pre-cadet 10', exactAge: 9 }),
    Object.freeze({ name: 'Pre-cadet 9', exactAge: 8 }),
    Object.freeze({ name: 'Mini 8', maximumAge: 7 })
  ]),
  ageFilterCategories: Object.freeze(['Senior', 'Junior', 'Youth']),
  genderOptions: Object.freeze(['All', 'Male', 'Female']),
  competitionTypes: Object.freeze([
    'National Championship',
    'Classification',
    'League',
    'Cup',
    'National Team Qualifications',
    'Friendly'
  ]),
  seasonCompetitions: Object.freeze([
    Object.freeze({ type: 'Classification', title: 'Qualifications / Classification', arabicTitle: 'جولة التصفيات (التصنيفية)' }),
    Object.freeze({ type: 'League', title: 'National League', arabicTitle: 'بطولة الدوري العام' }),
    Object.freeze({ type: 'Cup', title: 'Egyptian Cup', arabicTitle: 'بطولة كأس مصر' }),
    Object.freeze({ type: 'National Team Qualifications', title: 'National Team Qualifications', arabicTitle: 'تصفيات منتخب مصر لسباقات السرعة' })
  ])
});

const settingsPath = path.join(app.getPath('userData'), 'settings.json');
const databasePath = path.join(app.getPath('userData'), 'Data', 'RacingTimeClock.db');
let database;
let mainWindow;
let settings = { ...APP_CONFIG.defaultSettings };

try {
  settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsPath, 'utf8')) };
} catch {
  // Keep defaults when the application has not saved settings yet.
}
settings.fullScreen = true;

function saveSettings() {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
}

function queryRows(sql, parameters = []) {
  const statement = database.prepare(sql);
  try {
    statement.bind(parameters);
    const result = [];
    while (statement.step()) result.push(statement.getAsObject());
    return result;
  } finally {
    statement.free();
  }
}

function saveDatabase() {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  fs.writeFileSync(databasePath, Buffer.from(database.export()));
}

function persistDatabaseChange(sql, parameters = []) {
  database.run(sql, parameters);
  saveDatabase();
  return database.getRowsModified();
}

function initializeDatabase() {
  database.run('PRAGMA foreign_keys=ON');
  database.run(`CREATE TABLE IF NOT EXISTS Seasons (
    Id INTEGER PRIMARY KEY AUTOINCREMENT,
    Name TEXT NOT NULL,
    StartYear INTEGER NOT NULL,
    SeniorMinimumBirthYear INTEGER NOT NULL DEFAULT ${new Date().getFullYear() - 18},
    IsActive INTEGER NOT NULL DEFAULT 1
  )`);
  database.run(`CREATE TABLE IF NOT EXISTS Racers (
    Id INTEGER PRIMARY KEY AUTOINCREMENT,
    RacerId TEXT NOT NULL,
    Name TEXT NOT NULL,
    YearOfBirth INTEGER NOT NULL,
    IsMale INTEGER NOT NULL,
    RacingNumber TEXT NOT NULL DEFAULT '',
    Club TEXT NOT NULL DEFAULT '${APP_CONFIG.defaultClub}',
    IsActive INTEGER NOT NULL DEFAULT 1
  )`);
  database.run(`CREATE TABLE IF NOT EXISTS Races (
    Id INTEGER PRIMARY KEY AUTOINCREMENT,
    Distance TEXT NOT NULL,
    RaceType TEXT NOT NULL,
    CompetitionType TEXT NOT NULL DEFAULT '',
    StartDateTime TEXT NOT NULL,
    RacerCount INTEGER NOT NULL,
    IsCompleted INTEGER NOT NULL,
    SeasonId INTEGER NOT NULL REFERENCES Seasons(Id) ON DELETE RESTRICT
  )`);
  database.run(`CREATE TABLE IF NOT EXISTS RacerResults (
    Id INTEGER PRIMARY KEY AUTOINCREMENT,
    RaceId INTEGER NOT NULL REFERENCES Races(Id) ON DELETE CASCADE,
    RacerId INTEGER REFERENCES Racers(Id) ON DELETE RESTRICT,
    RacerNumber INTEGER NOT NULL,
    Position INTEGER NOT NULL,
    FinishTime INTEGER NOT NULL,
    FinishTimestamp INTEGER NOT NULL,
    Classification TEXT NOT NULL DEFAULT '',
    FinishStatus TEXT NOT NULL DEFAULT 'Finished',
    EventPosition INTEGER NOT NULL DEFAULT 0
  )`);
  database.run(`CREATE TABLE IF NOT EXISTS RacerSeasonClassifications (
    SeasonId INTEGER NOT NULL REFERENCES Seasons(Id) ON DELETE CASCADE,
    RacerId INTEGER NOT NULL REFERENCES Racers(Id) ON DELETE CASCADE,
    Distance TEXT NOT NULL,
    AgeCategory TEXT NOT NULL,
    IsMale INTEGER NOT NULL,
    Classification TEXT NOT NULL CHECK(Classification IN ('A', 'B')),
    SeedRank INTEGER NOT NULL,
    BestTime INTEGER NOT NULL,
    UpdatedAt TEXT NOT NULL,
    PRIMARY KEY (SeasonId, RacerId, Distance, AgeCategory, IsMale)
  )`);
  database.run(`CREATE TABLE IF NOT EXISTS RacerNationalTeamQualifications (
    SeasonId INTEGER NOT NULL REFERENCES Seasons(Id) ON DELETE CASCADE,
    RacerId INTEGER NOT NULL REFERENCES Racers(Id) ON DELETE CASCADE,
    AgeCategory TEXT NOT NULL CHECK(AgeCategory IN ('Senior', 'Junior')),
    IsAfricanTeam INTEGER NOT NULL DEFAULT 0 CHECK(IsAfricanTeam IN (0, 1)),
    AfricanShortRank INTEGER,
    AfricanShortPoints INTEGER,
    AfricanLongRank INTEGER,
    AfricanLongPoints INTEGER,
    IsWorldTeam INTEGER NOT NULL DEFAULT 0 CHECK(IsWorldTeam IN (0, 1)),
    WorldRank INTEGER,
    WorldDistance TEXT NOT NULL DEFAULT '100m',
    Source TEXT NOT NULL DEFAULT '',
    UpdatedAt TEXT NOT NULL,
    PRIMARY KEY (SeasonId, RacerId, AgeCategory),
    CHECK(IsAfricanTeam=1 OR (AfricanShortRank IS NULL AND AfricanLongRank IS NULL)),
    CHECK(IsWorldTeam=1 OR WorldRank IS NULL)
  )`);

  const schemaUpdates = [
    ['Racers', 'RacingNumber', "TEXT NOT NULL DEFAULT ''"],
    ['Racers', 'Club', `TEXT NOT NULL DEFAULT '${APP_CONFIG.defaultClub}'`],
    ['Races', 'CompetitionType', "TEXT NOT NULL DEFAULT ''"],
    ['Races', 'RaceCategory', `TEXT NOT NULL DEFAULT '${APP_CONFIG.trainingCategory}'`],
    ['RacerResults', 'Classification', "TEXT NOT NULL DEFAULT ''"],
    ['RacerResults', 'FinishStatus', "TEXT NOT NULL DEFAULT 'Finished'"],
    ['RacerResults', 'EventPosition', 'INTEGER NOT NULL DEFAULT 0']
  ];

  for (const [tableName, columnName, definition] of schemaUpdates) {
    const columns = queryRows(`PRAGMA table_info(${tableName})`);
    if (columns.some(column => column.name === columnName)) continue;
    database.run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
    if (tableName === 'Races' && columnName === 'RaceCategory') {
      database.run(`UPDATE Races SET RaceCategory='${APP_CONFIG.competitionCategory}' WHERE COALESCE(CompetitionType, '')<>''`);
    }
  }

  const currentDate = new Date();
  const currentSeasonStartYear = currentDate.getMonth() >= APP_CONFIG.autoSeasonStartMonth
    ? currentDate.getFullYear()
    : currentDate.getFullYear() - 1;
  const minimumSeasonYear = currentSeasonStartYear - APP_CONFIG.seasonsEachSideOfCurrent;
  const maximumSeasonYear = currentSeasonStartYear + APP_CONFIG.seasonsEachSideOfCurrent;

  for (let startYear = minimumSeasonYear; startYear <= maximumSeasonYear; startYear += 1) {
    if (queryRows('SELECT Id FROM Seasons WHERE StartYear=?', [startYear]).length) continue;
    const seasonName = `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;
    database.run('INSERT INTO Seasons(Name, StartYear, IsActive) VALUES(?, ?, 1)', [seasonName, startYear]);
  }

  const currentSeason = queryRows('SELECT Id FROM Seasons WHERE StartYear=? AND IsActive=1', [currentSeasonStartYear])[0];
  if (currentSeason) {
    settings.seasonId = currentSeason.Id;
    settings.seasonAuto = true;
  }

  saveDatabase();
  saveSettings();
}

function classificationLimit(distance) {
  const normalizedDistance = String(distance || '').replace(/\s/g, '').toLowerCase();
  return APP_CONFIG.classificationLimits[normalizedDistance] || 0;
}

function ageCategory(birthYear, seasonStartYear) {
  const age = Number(seasonStartYear) - Number(birthYear);
  const rule = APP_CONFIG.ageCategories.find(category =>
    category.minimumAge === 0
      ? age < 8
      : category.minimumAge !== undefined
        ? age >= category.minimumAge
        : category.maximumAge !== undefined
          ? age <= category.maximumAge
          : age === category.exactAge
  );
  return rule?.name || APP_CONFIG.ageCategories.at(-1).name;
}

function refreshSeasonClassifications(seasonId, distance) {
  const limit = classificationLimit(distance);
  if (!limit) return;

  const seasonStartYear = queryRows('SELECT StartYear FROM Seasons WHERE Id=?', [seasonId])[0]?.StartYear;
  if (!seasonStartYear) return;

  const results = queryRows(`SELECT RR.RacerId, MIN(RR.FinishTime) AS BestTime, P.IsMale, P.YearOfBirth
    FROM RacerResults RR
    JOIN Races R ON R.Id=RR.RaceId
    JOIN Racers P ON P.Id=RR.RacerId
    WHERE R.SeasonId=? AND R.Distance=? AND R.RaceCategory=? AND R.CompetitionType=?
      AND COALESCE(RR.FinishStatus, 'Finished')='Finished' AND RR.RacerId IS NOT NULL
    GROUP BY RR.RacerId`, [seasonId, distance, APP_CONFIG.competitionCategory, APP_CONFIG.classificationCompetition]);
  const groups = new Map();

  for (const result of results) {
    const category = ageCategory(result.YearOfBirth, seasonStartYear);
    const key = `${result.IsMale}|${category}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...result, AgeCategory: category });
  }

  database.run('DELETE FROM RacerSeasonClassifications WHERE SeasonId=? AND Distance=?', [seasonId, distance]);
  for (const group of groups.values()) {
    group.sort((first, second) => Number(first.BestTime) - Number(second.BestTime) || Number(first.RacerId) - Number(second.RacerId));
    group.forEach((result, index) => {
      const classification = index < limit ? 'A' : 'B';
      database.run(`INSERT INTO RacerSeasonClassifications
        (SeasonId, RacerId, Distance, AgeCategory, IsMale, Classification, SeedRank, BestTime, UpdatedAt)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [seasonId, result.RacerId, distance, result.AgeCategory, result.IsMale, classification, index + 1, result.BestTime, new Date().toISOString()]);
      database.run(`UPDATE RacerResults SET Classification=?
        WHERE RacerId=? AND RaceId IN (
          SELECT Id FROM Races WHERE SeasonId=? AND Distance=? AND RaceCategory=? AND CompetitionType=?
        ) AND COALESCE(FinishStatus, 'Finished')='Finished'`,
      [classification, result.RacerId, seasonId, distance, APP_CONFIG.competitionCategory, APP_CONFIG.classificationCompetition]);
    });
  }
}

function registerIpcHandlers() {
  ipcMain.handle('app:get-init', () => ({
    settings,
    seasons: queryRows('SELECT * FROM Seasons WHERE IsActive=1 ORDER BY StartYear DESC'),
    themeDark: settings.theme === 'Dark' || (settings.theme === 'System' && nativeTheme.shouldUseDarkColors),
    configuration: {
      defaultClub: APP_CONFIG.defaultClub,
      classificationLimits: APP_CONFIG.classificationLimits,
      classificationDisplayDistances: APP_CONFIG.classificationDisplayDistances,
      autoSeasonStartMonth: APP_CONFIG.autoSeasonStartMonth,
      seasonsEachSideOfCurrent: APP_CONFIG.seasonsEachSideOfCurrent,
      ageCategories: APP_CONFIG.ageCategories,
      ageFilterCategories: APP_CONFIG.ageFilterCategories,
      genderOptions: APP_CONFIG.genderOptions,
      competitionTypes: APP_CONFIG.competitionTypes,
      seasonCompetitions: APP_CONFIG.seasonCompetitions,
      raceDistances: APP_CONFIG.raceDistances,
      singleRacerDistances: APP_CONFIG.singleRacerDistances
    }
  }));

  ipcMain.handle('settings:set', (_event, settingKey, settingValue) => {
    settings[settingKey] = settingValue;
    saveSettings();
    if (settingKey === 'fullScreen' && mainWindow) mainWindow.setFullScreen(Boolean(settingValue));
    return settings;
  });

  ipcMain.handle('racers:list', () => queryRows('SELECT * FROM Racers ORDER BY Name COLLATE NOCASE'));
  ipcMain.handle('racer:save', (_event, racer) => {
    const club = racer.Club || APP_CONFIG.defaultClub;
    if (racer.Id) {
      persistDatabaseChange(`UPDATE Racers SET RacerId=?, Name=?, YearOfBirth=?, IsMale=?, RacingNumber=?, Club=?, IsActive=? WHERE Id=?`,
        [racer.RacerId, racer.Name, racer.YearOfBirth, Number(racer.IsMale), racer.RacingNumber, club, Number(racer.IsActive), racer.Id]);
    } else {
      persistDatabaseChange(`INSERT INTO Racers(RacerId, Name, YearOfBirth, IsMale, RacingNumber, Club, IsActive)
        VALUES(?, ?, ?, ?, ?, ?, ?)`,
      [racer.RacerId, racer.Name, racer.YearOfBirth, Number(racer.IsMale), racer.RacingNumber, club, Number(racer.IsActive)]);
    }
    return true;
  });
  ipcMain.handle('racer:status', (_event, racerId, isActive) => persistDatabaseChange('UPDATE Racers SET IsActive=? WHERE Id=?', [Number(isActive), racerId]));
  ipcMain.handle('racer:delete', (_event, racerId) => persistDatabaseChange('DELETE FROM Racers WHERE Id=?', [racerId]));
  ipcMain.handle('races:list', () => queryRows('SELECT R.*, S.Name AS SeasonName FROM Races R LEFT JOIN Seasons S ON S.Id=R.SeasonId ORDER BY StartDateTime DESC'));
  ipcMain.handle('competition:results', (_event, seasonId, competitionType, distance) => queryRows(`SELECT
    R.Id AS RaceId, R.SeasonId, R.Distance, R.StartDateTime, R.RacerCount,
    RR.Id AS ResultId, RR.RacerId, RR.RacerNumber, RR.Position, RR.EventPosition, RR.FinishTime, RR.FinishStatus, RR.Classification,
    P.Id AS PlayerId, P.Name, P.RacingNumber, P.YearOfBirth, P.IsMale,
    COALESCE(SC.Classification, RR.Classification) AS SeasonClassification, SC.SeedRank AS SeasonRank, SC.BestTime AS SeasonBestTime
    FROM Races R
    JOIN RacerResults RR ON RR.RaceId=R.Id
    JOIN Racers P ON P.Id=RR.RacerId
    LEFT JOIN RacerSeasonClassifications SC ON SC.SeasonId=R.SeasonId AND SC.RacerId=P.Id AND SC.Distance=R.Distance AND SC.IsMale=P.IsMale
    WHERE R.SeasonId=? AND R.RaceCategory=? AND R.CompetitionType=? AND R.Distance=?
    ORDER BY R.StartDateTime, R.Id, RR.Position`, [seasonId, APP_CONFIG.competitionCategory, competitionType, distance]));
  ipcMain.handle('classifications:list', () => queryRows('SELECT * FROM RacerSeasonClassifications ORDER BY SeasonId DESC, Distance, AgeCategory, IsMale, SeedRank'));
  ipcMain.handle('national-team:list', (_event, seasonId) => queryRows(`SELECT Q.*, P.Name, P.IsMale
    FROM RacerNationalTeamQualifications Q
    JOIN Racers P ON P.Id=Q.RacerId
    WHERE Q.SeasonId=? AND (Q.IsAfricanTeam=1 OR Q.IsWorldTeam=1)
    ORDER BY P.Name COLLATE NOCASE`, [seasonId]));
  ipcMain.handle('race:details', (_event, raceId) => queryRows(`SELECT RR.*, P.Name, P.RacingNumber, P.YearOfBirth
    FROM RacerResults RR LEFT JOIN Racers P ON P.Id=RR.RacerId WHERE RR.RaceId=? ORDER BY RR.Position`, [raceId]));

  ipcMain.handle('race:delete', (_event, raceId) => {
    const race = queryRows('SELECT SeasonId, Distance, RaceCategory, CompetitionType FROM Races WHERE Id=?', [raceId])[0];
    if (!race) return false;
    database.run('BEGIN');
    try {
      database.run('DELETE FROM RacerResults WHERE RaceId=?', [raceId]);
      database.run('DELETE FROM Races WHERE Id=?', [raceId]);
      if (race.RaceCategory === APP_CONFIG.competitionCategory && race.CompetitionType === APP_CONFIG.classificationCompetition) {
        refreshSeasonClassifications(race.SeasonId, race.Distance);
      }
      database.run('COMMIT');
      saveDatabase();
      return true;
    } catch (error) {
      database.run('ROLLBACK');
      throw error;
    }
  });

  ipcMain.handle('race:save', (_event, race) => {
    database.run('BEGIN');
    try {
      database.run(`INSERT INTO Races(Distance, RaceType, CompetitionType, RaceCategory, StartDateTime, RacerCount, IsCompleted, SeasonId)
        VALUES(?, ?, ?, ?, ?, ?, 1, ?)`,
      [race.distance, race.type, race.competition, race.raceCategory || APP_CONFIG.trainingCategory, race.startedAt, race.racers.length, race.seasonId]);
      const raceId = queryRows('SELECT last_insert_rowid() AS Id')[0].Id;
      [...race.racers].sort((first, second) => first.finishMs - second.finishMs).forEach((racer, index) => {
        database.run(`INSERT INTO RacerResults
          (RaceId, RacerId, RacerNumber, Position, FinishTime, FinishTimestamp, Classification, FinishStatus, EventPosition)
          VALUES(?, ?, ?, ?, ?, ?, ?, 'Finished', ?)`,
        [raceId, racer.racerId || null, racer.number, index + 1, Math.round(racer.finishMs * 10000), Math.round(racer.finishMs * 1000), racer.classification || '', index + 1]);
      });
      if (race.raceCategory === APP_CONFIG.competitionCategory && race.competition === APP_CONFIG.classificationCompetition) {
        refreshSeasonClassifications(race.seasonId, race.distance);
      }
      database.run('COMMIT');
      saveDatabase();
      return true;
    } catch (error) {
      database.run('ROLLBACK');
      throw error;
    }
  });

  ipcMain.handle('season:set', (_event, seasonId) => {
    settings.seasonId = seasonId;
    settings.seasonAuto = false;
    saveSettings();
    return true;
  });
  ipcMain.handle('season:add', (_event, startYear) => {
    if (!queryRows('SELECT Id FROM Seasons WHERE StartYear=?', [startYear]).length) {
      const seasonName = `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;
      database.run('INSERT INTO Seasons(Name, StartYear, IsActive) VALUES(?, ?, 1)', [seasonName, startYear]);
      saveDatabase();
    }
    return queryRows('SELECT * FROM Seasons WHERE StartYear=?', [startYear])[0];
  });
  ipcMain.handle('db:category', (_event, birthYear, seasonStartYear) => ageCategory(birthYear, seasonStartYear));
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    title: APP_CONFIG.name,
    icon: path.join(__dirname, 'assets', 'LOGO.ico'),
    ...APP_CONFIG.window,
    show: false,
    backgroundColor: '#F4F5F7',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.setFullScreen(Boolean(settings.fullScreen));
  });
  registerIpcHandlers();
}

app.whenReady().then(async () => {
  const SQL = await initSqlJs();
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  database = fs.existsSync(databasePath)
    ? new SQL.Database(fs.readFileSync(databasePath))
    : new SQL.Database();
  initializeDatabase();
  createMainWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
