# CyberCompanion (Cyber Academy)

**Note: This project is currently a Work In Progress (WIP).**

CyberCompanion is an interactive, fully offline desktop application built with Electron. It teaches web application security through hands-on tool tutorials, built-in practice labs, and in-app simulators and labs, with a red-team learning path and a separate blue-team section. Nothing is downloaded and nothing touches a real network target.

Created by **Jaser Halabi**
[LinkedIn Profile](https://www.linkedin.com/in/jaser-halabi/)

![CyberCompanion home screen](docs/screenshots/home.png)

---

## 🎯 Features

- **Red-team learning path** (modules 01-06): offline tutorials for the tools used in a web assessment, in a sensible learning order:
  - Nmap network scanning
  - SQL injection (SQLi)
  - Cross-Site Scripting (XSS)
  - sqlmap automation
  - Burp Suite proxy interception
  - Hydra brute-forcing

  Each module has a concept explanation, an analogy, a hands-on tutorial, and a reference table, plus an interactive tutorial overlay. Most modules also include an in-app simulator (terminal-style Nmap, Hydra and sqlmap simulators and a Burp-style intercept panel); Security Misconfiguration (Advanced A1) has its own practice labs instead.
- **Blue-team section** (B1-B4):
  - **SOC Wall**: a 5-minute shift in a live control room in its own window; triage alerts, prove each attack from the logs and choose the right fix.
  - **SOC Simulator (Simplified)**: triage streaming log alerts, flag real threats, and pick the right remediation.
  - **Network Traffic Analyst**: a Wireshark/tcpdump tutorial with a packet-capture lab and display-filter practice.
  - **Phishing Email Analysis**: read email headers, links and attachments to triage a reported-phishing queue, with the Phishing Inbox challenge.
  - **Defenses**: one page collecting the fixes and mitigations for every attack covered in the red-team path.
- **Advanced section** (A1-A2): Security Misconfiguration (OWASP A02:2025), with four guided labs and a chained challenge; and Incident Investigation, a defensive capstone where you read the logs of a breach, tag the evidence for each earlier attack and choose containment fixes.
- **17 built-in offline practice labs**, each opened in its own window from the relevant module: a Burp Suite interception lab, a SQL injection lab, a SQL injection UNION lab, three cross-site scripting labs (DOM, reflected, stored), a price tampering lab, a cookie manipulation lab, an HTTP header manipulation lab, four guided security misconfiguration labs (leaky headers, debug mode, exposed backup files, default credentials), a security misconfiguration challenge that chains them, an incident investigation challenge, the SOC Wall, a five-minute live traffic-monitoring shift, and the Phishing Inbox, a reported-phishing queue to triage. They are fully self-contained pages bundled with the app.
- **Terminal-style interface**: monospace UI with a collapsible sidebar, a home screen with a "continue" row that remembers your last module.
- **Legal-use framing**: every tutorial states that the commands are for systems you own or the built-in labs. Wordlists and credentials are referenced, not shipped.

## 📸 Screenshots

| SQL injection module | SQL injection lab |
| --- | --- |
| ![SQL injection module](docs/screenshots/module-sqli.png) | ![SQL injection lab](docs/screenshots/sqli-lab.png) |

| Burp Suite interception lab | SOC Wall |
| --- | --- |
| ![Burp Suite interception lab](docs/screenshots/burp-lab.png) | ![SOC Wall](docs/screenshots/soc-wall.png) |

| Phishing Inbox | Incident investigation |
| --- | --- |
| ![Phishing Inbox](docs/screenshots/phishing-inbox.png) | ![Incident investigation](docs/screenshots/incident-lab.png) |

## 🛠️ Technology Stack

- **Framework**: [Electron](https://www.electronjs.org/)
- **Frontend**: HTML5, CSS3, Vanilla JavaScript
- **Backend**: Node.js (Electron main process)
- **Packaging**: electron-builder

## 📁 Project Structure

```
CyberCompanion/
├── src/
│   ├── main/          Electron main process and preload bridge
│   ├── app/           Main window: UI, modules, styles, tutorials
│   └── labs/          Practice labs, one folder per topic
│       ├── shared/    Styles used by every lab
│       ├── burp/      Interception, price, cookie and header labs
│       ├── sqli/      SQL injection labs
│       ├── xss/       Cross-site scripting labs
│       ├── misconfig/ Security misconfiguration labs
│       ├── incident/  Incident investigation
│       ├── soc-wall/  SOC Wall
│       └── phishing/  Phishing Inbox
├── assets/            Fonts and app icon
├── docs/screenshots/  README images
├── scripts/           CSS check and Windows build script
└── tests/             Automated tests
```

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) and npm (used to install dependencies and run the app in development)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/JaserHalabi/CyberCompanion.git
   cd CyberCompanion
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Run the application**
   ```bash
   npm start
   ```

4. **Run the tests** (optional)
   ```bash
   npm test
   ```

### Building for Production
To build a standalone installer for Windows:
```bash
npm run dist
```
The compiled installer will be available in the `dist/` directory.

## 📝 License
This project is licensed under the MIT License.
