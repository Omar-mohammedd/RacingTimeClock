const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('app:get-init'),
  set: (...argumentsList) => ipcRenderer.invoke('settings:set', ...argumentsList),
  racers: () => ipcRenderer.invoke('racers:list'),
  saveRacer: racer => ipcRenderer.invoke('racer:save', racer),
  status: (...argumentsList) => ipcRenderer.invoke('racer:status', ...argumentsList),
  deleteRacer: racerId => ipcRenderer.invoke('racer:delete', racerId),
  races: () => ipcRenderer.invoke('races:list'),
  competitionResults: (seasonId, competitionType, distance) => ipcRenderer.invoke('competition:results', seasonId, competitionType, distance),
  classifications: () => ipcRenderer.invoke('classifications:list'),
  nationalTeam: seasonId => ipcRenderer.invoke('national-team:list', seasonId),
  raceDetails: raceId => ipcRenderer.invoke('race:details', raceId),
  relayDetails: relayEventId => ipcRenderer.invoke('relay:details', relayEventId),
  deleteRace: raceId => ipcRenderer.invoke('race:delete', raceId),
  saveRace: race => ipcRenderer.invoke('race:save', race),
  setSeason: seasonId => ipcRenderer.invoke('season:set', seasonId),
  addSeason: startYear => ipcRenderer.invoke('season:add', startYear),
  category: (...argumentsList) => ipcRenderer.invoke('db:category', ...argumentsList)
});
