'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * CyberCompanion — Secure Preload Bridge
 *
 * Exposes a minimal, typed API to the renderer process.
 * No raw Node.js modules (fs, child_process, etc.) are leaked.
 */
contextBridge.exposeInMainWorld('labAPI', {
  /** Fetch tutorials from main process to bypass cache */
  getTutorials:  () => ipcRenderer.invoke('lab:getTutorials'),

  /** Open the standalone Burp Suite Lab window */
  openBurpLab: () => ipcRenderer.invoke('lab:openBurpLab'),

  /** Open the Price Tampering Lab window */
  openPriceTamperingLab: () => ipcRenderer.invoke('lab:openPriceTamperingLab'),

  /** Open the Cookie Manipulation Lab window */
  openCookieManipulationLab: () => ipcRenderer.invoke('lab:openCookieManipulationLab'),

  /** Open the Header Manipulation Lab window */
  openHeaderManipulationLab: () => ipcRenderer.invoke('lab:openHeaderManipulationLab'),

  /** Open the SQL Injection login bypass lab window */
  openSQLiLab: () => ipcRenderer.invoke('lab:openSQLiLab'),

  /** Open the SQL Injection UNION extraction lab window */
  openSQLiUnionLab: () => ipcRenderer.invoke('lab:openSQLiUnionLab'),

  /** Open the reflected XSS lab window */
  openXssReflectedLab: () => ipcRenderer.invoke('lab:openXssReflectedLab'),

  /** Open the stored XSS lab window */
  openXssStoredLab: () => ipcRenderer.invoke('lab:openXssStoredLab'),

  /** Open the DOM-based XSS lab window */
  openXssDomLab: () => ipcRenderer.invoke('lab:openXssDomLab'),

  /** Open the Leaky Headers Lab window */
  openMisconfigHeadersLab: () => ipcRenderer.invoke('lab:openMisconfigHeadersLab'),

  /** Open the Debug Mode Lab window */
  openMisconfigDebugLab: () => ipcRenderer.invoke('lab:openMisconfigDebugLab'),

  /** Open the Exposed Backup Files Lab window */
  openMisconfigFilesLab: () => ipcRenderer.invoke('lab:openMisconfigFilesLab'),

  /** Open the Default Credentials Lab window */
  openMisconfigCredsLab: () => ipcRenderer.invoke('lab:openMisconfigCredsLab'),

  /** Open the security misconfiguration challenge window */
  openMisconfigLab: () => ipcRenderer.invoke('lab:openMisconfigLab'),

  /** Open the incident investigation challenge window */
  openIncidentLab: () => ipcRenderer.invoke('lab:openIncidentLab'),
  openPhishingLab: () => ipcRenderer.invoke('lab:openPhishingLab'),

  /** Open the SOC Wall challenge window */
  openSocWallLab: () => ipcRenderer.invoke('lab:openSocWallLab')
});
