// CyberCompanion Security Misconfiguration labs: guide definitions (four guided labs + the challenge).
// DOM-free. Browser: window.MisconfigGuides. Node: module.exports (tests).
// All HTML strings here are static; never interpolate dynamic values into them.
(function () {
  'use strict';

  const H = 'portal.larkfield-medical.local';

  const SECURITY_HEADERS = 'The page also leaves out four safety headers: <code>Content-Security-Policy</code>, <code>Strict-Transport-Security</code>, <code>X-Frame-Options</code> and <code>X-Content-Type-Options</code>. Missing things cannot be highlighted, so remember them.';

  const LABS = {
    headers: {
      id: 'headers',
      name: 'Leaky Headers Lab',
      intro: 'Every web server answers with <strong>headers</strong>: small notes sent before the page itself. Careless servers put too much in them. You will read the headers of the Larkfield Medical Practice portal and see what they give away.',
      steps: [
        {
          title: 'Read the server headers',
          desc: 'A HEAD request asks the server for its headers only, with no page. In curl you add <code>-I</code> (a capital i).',
          code: 'curl -I http://' + H + '/',
          action: 'Click the terminal under the browser, type the command and press Enter.',
          why: 'The <code>Server:</code> line names the exact web server and version, and <code>X-Powered-By:</code> names the language. An attacker can search for known bugs in those exact versions. ' + SECURITY_HEADERS,
          hint: 'Copy the command exactly, including <code>-I</code>. Type <code>help</code> to list the commands.',
          look: 'Find a line that starts with <code>Server:</code> and a line that starts with <code>X-Powered-By:</code>. Read the software names and version numbers after them.',
          marks: [
            { text: 'Server: Apache/2.4.49 (Ubuntu)', why: 'The web server and its exact version. Apache 2.4.49 has a known path traversal bug.' },
            { text: 'X-Powered-By: PHP/7.4.3', why: 'The programming language and its exact version. Old versions have public bugs.' }
          ],
          target: 'term',
          check: function (ev) { return ev.source === 'terminal' && !!ev.headersOnly && ev.path === '/'; }
        },
        {
          title: 'Check a second page',
          desc: 'Is that just the home page, or does the whole site talk like this? Ask for the headers of a different page.',
          code: 'curl -I http://' + H + '/robots.txt',
          action: 'Run the command in the terminal.',
          why: 'The same <code>Server:</code> line appears on every page. The banner is a server-wide setting, not one page, so one setting fixes it for the whole site.',
          hint: 'Use any other path on the site, for example <code>/robots.txt</code>. It must not be just <code>/</code> again.',
          look: 'Find the <code>Server:</code> line again and compare it with the first answer. Is it the same?',
          marks: [
            { text: 'Server: Apache/2.4.49 (Ubuntu)', why: 'Same banner on a different page. The whole server leaks it.' }
          ],
          target: 'term',
          check: function (ev) { return ev.source === 'terminal' && !!ev.headersOnly && ev.path !== '/'; }
        }
      ],
      banner: {
        title: 'Lab solved',
        text: 'You read the server and language versions straight from the headers, with no hacking at all. The server also sent none of the four security headers.',
        fixes: [
          'Hide version banners: <code>ServerTokens Prod</code> and <code>ServerSignature Off</code> in Apache, <code>expose_php = Off</code> in PHP.',
          'Add the four security headers: <code>Content-Security-Policy</code>, <code>Strict-Transport-Security</code>, <code>X-Frame-Options</code>, <code>X-Content-Type-Options</code>.'
        ]
      }
    },

    debug: {
      id: 'debug',
      name: 'Debug Mode Lab',
      intro: 'Developers switch on <strong>debug mode</strong> to see what went wrong. If it stays on in production, error pages show strangers how the site is built. You will make the Larkfield portal crash on purpose and read what it tells you.',
      steps: [
        {
          title: 'Open a normal page',
          desc: 'Start with a page that works. Click Appointments to open Book an appointment. After it opens, look at the address bar: it ends in <code>?id=1</code>. That number tells the site which appointment to show.',
          action: 'Click Appointments on the clinic home page (or type the address in the address bar).',
          why: 'Parameters like <code>?id=1</code> are inputs the code reads. Next you will send one the code does not expect.',
          hint: 'Click Appointments on the clinic home page, or type <code>' + H + '/appointments.php?id=1</code>.',
          look: 'Find <code>?id=</code> followed by a number at the end of the address bar. Remember how a normal page looks.',
          marks: [
            { text: 'Appointment #1', why: 'A normal answer. The code expected a number and got one.' }
          ],
          target: 'addr',
          check: function (ev) { return ev.view === 'appointments' && !ev.headersOnly; }
        },
        {
          title: 'Break it with a letter',
          desc: 'The code expects a number. Change <code>id=1</code> to <code>id=abc</code> and see what happens.',
          code: H + '/appointments.php?id=abc',
          action: 'Edit the address bar and press Enter.',
          why: 'A safe site shows a plain "Something went wrong". This one has <code>APP_DEBUG=true</code>, so it prints the error type, the folders on the server, and its settings. Attackers use that to plan their next move.',
          hint: 'In the address bar, change <code>1</code> to <code>abc</code> after <code>id=</code>.',
          look: 'Find three things on the error page: the <strong>error type</strong> (the short name just above the big error message), a <strong>file path</strong> on the server (it starts with <code>/</code>), and the setting that switches debug mode on (its name contains <code>DEBUG</code>).',
          marks: [
            { text: 'TypeError', why: 'The error type: the code got text where it wanted a number.' },
            { text: '/var/www/larkfield-portal/', why: 'The real folder where the site lives on the server.' },
            { text: 'APP_DEBUG', why: 'The setting that turned on this detailed error page.' }
          ],
          target: 'addr',
          check: function (ev) { return ev.view === 'debug' && ev.path === '/appointments.php' && !ev.headersOnly; }
        }
      ],
      banner: {
        title: 'Lab solved',
        text: 'One odd value made the portal print its error type, its folder layout and its settings. Nothing was hacked: debug mode was simply left on.',
        fixes: [
          'Set <code>APP_DEBUG=false</code> in production.',
          'Show visitors a generic error page that says nothing about the code.',
          'Log the details on the server where only staff can read them.'
        ]
      }
    },

    files: {
      id: 'files',
      name: 'Exposed Backup Files Lab',
      intro: 'Sometimes a site shows its own secrets. A hint file, an open folder and a forgotten backup can lead to a database password. You will follow that trail on the Larkfield portal.',
      steps: [
        {
          title: 'Read robots.txt',
          desc: '<code>robots.txt</code> tells search engines which folders not to list. Anyone can read it, so it also tells you which folders the owner wants hidden. Optional: <code>gobuster dir -u http://portal.larkfield-medical.local -w common.txt</code> finds the same folders by guessing common names.',
          code: H + '/robots.txt',
          action: 'Type the address in the address bar and press Enter (or run <code>curl</code> on it).',
          why: 'The <code>Disallow</code> lines are a list of places the owner would rather you did not look. A file like this is a request to search engines, not a lock.',
          hint: 'Type <code>' + H + '/robots.txt</code> in the address bar.',
          look: 'Find the lines that start with <code>Disallow:</code>. Each one is a folder name.',
          marks: [
            { text: 'Disallow: /backup/', why: 'A folder the owner wants hidden. Hidden things are interesting.' },
            { text: 'Disallow: /admin/', why: 'Another hidden folder. Keep it in mind for later.' }
          ],
          target: 'addr',
          check: function (ev) { return ev.view === 'robots' && !ev.headersOnly; }
        },
        {
          title: 'Open the backup folder',
          desc: 'Open the first folder from the list. Some servers show every file in a folder when there is no home page. This is called <strong>directory listing</strong>.',
          code: H + '/backup/',
          action: 'Type the address in the address bar and press Enter.',
          why: 'The server shows a page titled "Index of" because directory listing is switched on. Anyone can see every file in the folder.',
          hint: 'Add <code>/backup/</code> to the address, with the slash at the end.',
          look: 'Find a page title that starts with <code>Index of</code>, and a file whose name ends in <code>.bak</code>. A .bak file is a backup copy.',
          marks: [
            { text: 'Index of /backup', why: 'The page title of an open folder listing.' },
            { text: 'config.php.bak', why: 'A backup copy of a settings file, left on the public site.' }
          ],
          target: 'addr',
          check: function (ev) { return ev.view === 'listing' && !ev.headersOnly; }
        },
        {
          title: 'Open the backup file',
          desc: 'Someone copied the live settings file here before an update and forgot to remove it. Open it.',
          code: H + '/backup/config.php.bak',
          action: 'Click the file in the listing, or type its address.',
          why: 'The server only runs files ending in <code>.php</code>. A <code>.bak</code> copy is sent as plain text, so you can read the database password and the developer notes.',
          hint: 'Click <code>config.php.bak</code> in the list, or run <code>curl http://' + H + '/backup/config.php.bak</code>.',
          look: 'Find a line with a database password (a name ending in <code>_PASS</code>) and a developer note that starts with <code>TODO</code>.',
          marks: [
            { text: 'DB_PASS', why: 'The database password, readable by anyone.' },
            { text: 'TODO', why: 'A developer note. It hints at another weak spot.' }
          ],
          target: 'addr',
          check: function (ev) { return ev.view === 'file' && ev.path === '/backup/config.php.bak' && !ev.headersOnly; }
        }
      ],
      banner: {
        title: 'Lab solved',
        text: 'A public hint file led to an open folder, and the folder held a backup with a database password. No exploit was needed.',
        fixes: [
          'Turn off directory listing (<code>Options -Indexes</code> in Apache).',
          'Keep backups and config copies out of the web root.',
          'Remember: <code>robots.txt</code> is not access control. Anyone can read it.'
        ]
      }
    },

    creds: {
      id: 'creds',
      name: 'Default Credentials Lab',
      intro: 'Many products ship with a default login. If the installer never changes it, anyone can sign in. You will find out what runs the Larkfield staff panel and look up its default login.',
      steps: [
        {
          title: 'Find the admin panel',
          desc: 'Staff sign in at <code>/admin/</code>. Open it and see which product runs it.',
          code: H + '/admin/',
          action: 'Type the address in the address bar and press Enter.',
          why: 'Knowing the product name is the first step. Vendors publish manuals, and manuals list default logins.',
          hint: 'Add <code>/admin/</code> to the address. The robots.txt file also points to it.',
          look: 'Find the product name on the sign-in page, in the heading and in the small print at the bottom.',
          marks: [
            { text: 'ClinicDesk', why: 'The product that runs the staff panel. Search its manual next.' }
          ],
          target: 'addr',
          check: function (ev) { return ev.view === 'admin-login' && !ev.headersOnly; }
        },
        {
          title: 'Try a wrong login',
          desc: 'See how the form reacts to a bad login. Type any username and password and sign in.',
          action: 'Type any username and password in the sign-in form and click Sign in.',
          why: 'Knowing what a failed login looks like lets you tell it from a success. Note that the form allows unlimited tries.',
          hint: 'Try <code>test</code> and <code>test</code>. Anything but the right login works.',
          look: 'Find the red message that tells you the sign-in did not work.',
          marks: [
            { text: 'Sign-in failed: incorrect username or password.', why: 'What a failed login looks like. The form lets you keep trying.' }
          ],
          target: 'admin',
          check: function (ev) { return ev.view === 'admin-fail'; }
        },
        {
          title: 'Use the default login',
          desc: 'You do not have to guess. Real vendor manuals publish their defaults. The ClinicDesk Installation Guide says: "First sign-in uses the default login admin / admin. Change it after setup."',
          action: 'Enter the default username and password from the guide and click Sign in.',
          why: 'Default credentials are in public manuals and every scanner tries them. Changing them is part of setup, not an optional extra.',
          hint: 'Username <code>admin</code>, password <code>admin</code>.',
          look: 'Find the flag on the dashboard: a word in capital letters followed by text in curly braces { }. It proves you got in.',
          marks: [
            { text: 'FLAG{default_creds_and_debug_mode}', why: 'The flag. You signed in as an administrator with a default login.' }
          ],
          target: 'admin',
          check: function (ev) { return ev.view === 'admin-dash'; }
        }
      ],
      banner: {
        title: 'Lab solved',
        text: 'You signed in to the staff panel with the vendor default login. No hacking was needed, just the manual.',
        fixes: [
          'Change default credentials during installation.',
          'Limit sign-in attempts (lock out or slow down after a few wrong tries).',
          'Restrict admin panels by network (VPN or allowed IP addresses) and add multi-factor authentication.'
        ]
      }
    },

    challenge: {
      id: 'challenge',
      name: 'Security Misconfiguration Challenge',
      intro: 'Larkfield Medical Practice\'s patient portal was put live with its out-of-the-box settings. Nothing here needs an exploit: read what the server gives away and follow it to the staff admin panel.',
      steps: [
        {
          title: 'Read the server headers',
          desc: 'Before touching the site, ask the server what it is. A HEAD request returns only the response headers.',
          code: 'curl -I http://portal.larkfield-medical.local/',
          action: 'Type the command in the terminal under the browser and press Enter.',
          why: '<code>Server: Apache/2.4.49 (Ubuntu)</code> and <code>X-Powered-By: PHP/7.4.3</code> name exact versions an attacker can look up (2.4.49 has a known path traversal bug). Also notice what is missing: no <code>Content-Security-Policy</code>, <code>Strict-Transport-Security</code>, <code>X-Frame-Options</code> or <code>X-Content-Type-Options</code>.',
          hint: 'Copy the command exactly, including -I (capital i). Type help to list the commands.',
          check: function (ev) { return ev.source === 'terminal' && ev.headersOnly; }
        },
        {
          title: 'Trigger an error page',
          desc: 'Open Book an appointment: the URL ends in <code>?id=1</code>. Give it something the code does not expect, or ask for a page that does not exist.',
          code: 'portal.larkfield-medical.local/appointments.php?id=abc',
          action: 'Type the URL in the address bar and press Enter (or curl it).',
          why: 'A production site should show a plain "Something went wrong". This one runs with <code>APP_DEBUG=true</code>, so it prints the exception, a stack trace with absolute paths under <code>/var/www/larkfield-portal/</code>, and the environment, including <code>PHP 7.4.3</code>.',
          hint: 'Change id=1 to id=abc in the address bar. A made-up page like /nothing-here also works.',
          check: function (ev) { return ev.view === 'debug' && !ev.headersOnly; }
        },
        {
          title: 'Find the hidden paths',
          desc: 'Sites tell search engines what not to index in <code>robots.txt</code>, which anyone can read. A wordlist scan with gobuster finds the same folders.',
          code: 'curl http://portal.larkfield-medical.local/robots.txt\ngobuster dir -u http://portal.larkfield-medical.local -w common.txt',
          action: 'Run either command, then open /backup/ in the browser.',
          why: '<code>Disallow</code> lines are a list of places the owner wants hidden. Opening <code>/backup/</code> shows an "Index of" page: directory listing is switched on, so Apache lists every file in the folder.',
          hint: 'robots.txt lists /backup/ and /admin/. Type portal.larkfield-medical.local/backup/ in the address bar.',
          check: function (ev) { return ev.view === 'listing' && !ev.headersOnly; }
        },
        {
          title: 'Read the backup config',
          desc: 'Someone copied the live configuration to the web root before an update and never removed it.',
          action: 'Click config.php.bak in the listing.',
          why: 'PHP only runs files ending in <code>.php</code>, so a <code>.bak</code> copy is served as plain text: database login, <code>APP_DEBUG</code>, and a TODO saying the ClinicDesk admin login is still the default.',
          hint: 'It is the first file in Index of /backup. You can also run curl http://portal.larkfield-medical.local/backup/config.php.bak.',
          check: function (ev) { return ev.view === 'file' && ev.path === '/backup/config.php.bak' && !ev.headersOnly; }
        },
        {
          title: 'Sign in with the default login',
          desc: 'The TODO says the admin login was never changed from the vendor default. Robots.txt already told you where the admin panel lives.',
          action: 'Open /admin/ in the browser and sign in to ClinicDesk with the default username and password.',
          why: 'Default credentials are published in vendor manuals and tried by every scanner. Changing them is part of setup, not an optional extra.',
          hint: 'Go to portal.larkfield-medical.local/admin/ and use username admin, password admin.',
          check: function (ev) { return ev.view === 'admin-dash'; }
        }
      ],
      banner: {
        title: 'Lab solved',
        text: 'Every step used a setting, not a bug: version banners and missing security headers, a debug page that leaked paths and config, a public <code>robots.txt</code> that pointed at hidden folders, directory listing that exposed a backup file, and a default admin login.',
        fixes: [
          'Turn off debug mode (<code>APP_DEBUG=false</code>).',
          'Disable directory listing and remove backups from the web root.',
          'Change default credentials before go-live.',
          'Add security headers and hide version banners.'
        ]
      }
    }
  };

  const LAB_IDS = ['headers', 'debug', 'files', 'creds', 'challenge'];

  function getLab(id) {
    return typeof id === 'string' && Object.prototype.hasOwnProperty.call(LABS, id) ? LABS[id] : LABS.challenge;
  }

  const MisconfigGuides = { LAB_IDS, getLab };

  if (typeof window !== 'undefined') window.MisconfigGuides = MisconfigGuides;
  if (typeof module !== 'undefined' && module.exports) module.exports = MisconfigGuides;
})();
