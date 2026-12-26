// CyberCompanion Phishing Inbox: the reported-phish queue engine for the Blue Team "analyse the email" challenge.
// DOM-free and fully seeded. Browser: window.PhishInbox. Node: module.exports (tests).
// Everything here is invented: Tidewater Outfitters does not exist, every outside domain ends in .example, and the
// IP addresses come from the documentation ranges 192.0.2.0/24, 198.51.100.0/24 and 203.0.113.0/24 (internal: 10.0.0.0/8).
(function () {
  'use strict';

  const COMPANY = 'Tidewater Outfitters';
  const DOMAIN = 'tidewater-outfitters.local';
  const INBOX_SIZE = 12;
  const PHISH_COUNT = 8;
  const SAFE_COUNT = 4;

  // ---------- tuning ----------
  const VERDICT_POINTS = 30;          // the right Phishing / Safe call
  const TELL_POINTS = 20;             // pointing at a genuine giveaway
  const RESPONSE_POINTS = 50;         // the right response
  const WRONG_VERDICT_PENALTY = 30;
  const FALSE_ALARM_PENALTY = 10;     // pointing at an ordinary part of a phishing email
  const WRONG_RESPONSE_PENALTY = 15;
  // Accuracy credit lost per email (each email starts at 1 and is floored at 0, with no cap on the cost of false alarms).
  // Calling a phish Safe (the dangerous slip) and calling a safe email Phishing both cost 0.8. False alarms cost 0.15 for
  // the first and 0.30 for each after; wrong responses 0.35 for the first and 0.70 for each after. So one honest slip is
  // forgiven (a perfect inbox with one wrong response still grades A), while blind clicking piles up costs and grades D
  // or F. Repeat clicks on a part already tried are free and do not count.
  const MISSED_PHISH_COST = 0.8;      // a phish marked Safe
  const FALSE_POSITIVE_COST = 0.8;    // a safe email marked Phishing
  const ALARM_FIRST_COST = 0.15, ALARM_NEXT_COST = 0.30;
  const RESPONSE_FIRST_COST = 0.35, RESPONSE_NEXT_COST = 0.70;
  function escalating(n, first, next) { return n <= 0 ? 0 : first + next * (n - 1); }
  const FIRST_RECEIVED_MIN = 8 * 60 + 5; // the first report arrives at 08:05
  const GRADES = [[0.9, 'A'], [0.75, 'B'], [0.55, 'C'], [0.35, 'D']]; // minimum accuracy; anything lower is F

  const MX = 'mx1.' + DOMAIN;
  const DAY = 'Mon, 02 Nov 2026';

  // ---------- seeded randomness ----------
  function makeRng(seed) {
    let st = (Math.imul((seed | 0) ^ 0x9e3779b9, 2654435761) + 12345) >>> 0;
    const api = {
      next() { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; },
      int(n) { return Math.floor(api.next() * n); },
      pick(a) { return a[api.int(a.length)]; },
      get state() { return st; },
      set state(v) { st = v >>> 0; }
    };
    api.next(); api.next();
    return api;
  }

  function shuffle(rng, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  // ---------- staff and reporter notes ----------
  const STAFF = [
    'Priya Nair', 'Marcus Webb', 'Elena Rossi', 'Tomas Berg', 'Hannah Okafor', 'Dev Patel', 'Sofia Lindqvist',
    'Callum Reid', 'Aisha Rahman', 'Jonas Keller', 'Mei Tan', 'Liam Doyle', 'Nadia Costa', 'Owen Fraser'
  ];
  // One shared pool per situation, used by phishing and safe emails alike, so a note never gives the verdict away.
  const NOTES = {
    none: [
      'I did not click anything. It just looked wrong to me, so I used the Report phishing button.',
      'Not sure about this one. I have not opened or clicked anything, I only read it.',
      'This landed in my inbox this morning and felt off. I have left it alone.',
      'I was not expecting this, so I did not touch it and reported it straight away.',
      'This looked odd to me, so I am reporting it just in case. Could you check?',
      'It says it is urgent and I was not expecting it. Is it real?',
      'I do not recognise the wording of this one, can someone take a look?',
      'My team thinks this might be a scam. Can you confirm?'
    ],
    password: [
      'I clicked the link and typed my password before I stopped to think. Sorry.',
      'I followed the link and signed in, then started to worry about it, so I am reporting it.',
      'I entered my username and password on the page it sent me to, then got worried.'
    ],
    attachment: [
      'I opened the attachment and nothing seemed to happen. Is that normal?',
      'I double-clicked the attached file, then stopped and reported it.',
      'I opened the file to see what it was and now I am not sure I should have.'
    ]
  };

  // ---------- the option sets ----------
  const OPTION_LABELS = {
    purge: 'Remove it from every inbox and block the sender',
    'purge-reset': 'Remove it from every inbox, block the sender, reset the reporter\'s password and sign them out everywhere',
    'purge-isolate': 'Remove it from every inbox, block the sender and isolate the reporter\'s laptop for investigation',
    'delete-one': 'Delete the reporter\'s copy only',
    release: 'Release it and thank the reporter',
    block: 'Delete it and block the sender',
    reset: 'Reset the reporter\'s password'
  };
  const PHISH_OPTIONS = ['purge', 'purge-reset', 'purge-isolate', 'delete-one'];
  const SAFE_OPTIONS = ['release', 'block', 'reset'];
  const RIGHT_FOR_SITUATION = { none: 'purge', password: 'purge-reset', attachment: 'purge-isolate' };

  const PHISH_WHY = {
    purge: {
      none: 'Nobody clicked or opened anything, so removing every copy and blocking the sender stops the rest of the company from falling for it. Nothing more is needed.',
      password: 'The email is gone and the sender is blocked, but the reporter already typed their password into the fake page. The attacker has it, so it must be reset and every session signed out.',
      attachment: 'The email is gone and the sender is blocked, but the reporter opened the attachment, so their laptop may already be running the attacker\'s code. It needs isolating and investigating.'
    },
    'purge-reset': {
      none: 'Nobody typed a password, so resetting it and signing the reporter out everywhere disrupts them for nothing. Removing the email and blocking the sender is enough.',
      password: 'The reporter typed their password into the fake page, so the attacker holds it. Resetting it and signing out every session shuts the door, and removing the email protects everyone else.',
      attachment: 'The reporter opened a file, they did not type a password. A reset does nothing about what the attachment may have run on the laptop, which needs isolating.'
    },
    'purge-isolate': {
      none: 'Nothing was opened, so there is nothing running on the laptop. Isolating it takes a working colleague offline for no reason; removing the email and blocking the sender is enough.',
      password: 'The reporter typed a password, they did not open a file. The stolen password is the risk, so reset it and sign them out. Isolating the laptop does not take the password back.',
      attachment: 'The reporter opened the attachment, so malware may be running on their laptop. Isolate it for investigation, remove the email everywhere and block the sender so nobody else opens it.'
    },
    'delete-one': {
      none: 'Other staff received the same email and still have it, and the sender is not blocked. Deleting one copy leaves the rest of the company exposed.',
      password: 'Other staff may have the same email, the sender is not blocked, and the reporter\'s typed password is still with the attacker. This fixes none of it.',
      attachment: 'Other staff may have the same email, the sender is not blocked, and the laptop that opened the attachment is still on the network.'
    }
  };
  const SAFE_WHY = {
    block: 'This is a real sender. Blocking them would stop genuine mail reaching the company, and the report was a false positive, not an attack.',
    reset: {
      none: 'Nothing was compromised: the reporter only reported the email and typed nothing. Resetting their password would just be a disruption.',
      password: 'Nothing was compromised: the link went to our real sign-in page, so the password was only ever typed into the company\'s own system. Resetting it would just be a disruption.',
      attachment: 'Nothing was compromised: the reporter opened a plain document from a genuine sender, and no password was involved. Resetting it would just be a disruption.'
    }
  };
  const SAFE_RELEASE_EXTRA = {
    none: '',
    password: ' The reporter signed in through that genuine link, so nothing was exposed.',
    attachment: ' The reporter opened a plain document from a genuine sender, so nothing is at risk.'
  };

  // ---------- email templates ----------
  const P = (text) => ({ kind: 'p', text });
  const A = (text, href) => ({ kind: 'link', text, href });
  const FILE_ZIP = 'Password-protected ZIP archive';

  // Fields: id, kind, situations, from [name, address], replyTo, returnPath, hops (newest first, [host, ip]),
  // auth {spf, dkim, dmarc}, dkimD, msgDomain, mid, subject, body (ids b1..), attachments (ids a1..),
  // tells {partId: explanation}, bad (strings that must only appear in tells), real (why a safe email is genuine).
  const TEMPLATES = [
    // ----- phishing -----
    {
      id: 'mailbox-full', kind: 'phish', situations: ['none', 'password'],
      from: ['Tidewater IT Support', 'helpdesk@tidewater-outfiters.example'],
      returnPath: 'bounce@tidewater-outfiters.example',
      hops: [['relay7.bulkpost.example', '203.0.113.45'], ['app02.bulkpost.example', '203.0.113.46']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'relay7.bulkpost.example', mid: '5d1e9a40.7731',
      subject: 'Your mailbox storage is almost full',
      body: [
        P('Hello {first},'),
        P('Your Tidewater mailbox has used 98% of its storage allowance. Please confirm your account to increase it.'),
        A('Increase my mailbox storage', 'https://mail-storage.tidewater-outfiters.example/signin'),
        P('Thank you,\nTidewater IT Support')
      ],
      attachments: [],
      tells: {
        sender: 'The sender domain is tidewater-outfiters.example, one letter short of the real tidewater-outfitters.local, so this is a look-alike.',
        'h-from': 'The From address is on tidewater-outfiters.example, a look-alike of the company domain with a letter missing.',
        'h-return-path': 'The return path is also on the look-alike domain tidewater-outfiters.example, not the real company domain.',
        'h-auth': 'The checks pass, but only for tidewater-outfiters.example, the attacker\'s own look-alike domain. A pass shows the domain is genuine for its owner, not that it is Tidewater.',
        b3: 'The link goes to a sign-in page on the look-alike domain tidewater-outfiters.example, so anything typed there goes to the attacker.'
      },
      bad: ['tidewater-outfiters.example']
    },
    {
      id: 'ceo-giftcards', kind: 'phish', situations: ['none'],
      from: ['Graham Holt (CEO)', 'graham.holt.ceo@freemail-hub.example'],
      replyTo: 'g.holt.private@freemail-hub.example',
      returnPath: 'graham.holt.ceo@freemail-hub.example',
      hops: [['smtp-out3.mailrelay-eu.example', '198.51.100.62']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'smtp-out3.mailrelay-eu.example', mid: 'c4408be2.1190',
      subject: 'Are you at your desk?',
      body: [
        P('{first},'),
        P('I am in back-to-back meetings all day and cannot take calls. I need a small favour and it has to stay between us for now.'),
        P('Please buy five gift cards of $100 each from the shop around the corner today, scratch off the codes and send me photos of them. Do not mention this to anyone else. I will reimburse you tonight.'),
        P('Graham')
      ],
      attachments: [],
      tells: {
        sender: 'The display name says CEO, but the address is on an outside free-mail service, not tidewater-outfitters.local.',
        'h-from': 'The name claims to be the CEO while the address is an outside free-mail mailbox, a classic display-name trick.',
        'h-return-path': 'The mail was sent from an outside free-mail address, not from the company\'s own mail system.',
        'h-reply-to': 'The Reply-To is a different private mailbox, so any answer would go to the attacker rather than to the CEO.',
        'h-auth': 'The checks pass, but only for the outside free-mail domain freemail-hub.example. Anyone can send authenticated mail from their own account.',
        b2: 'Saying the matter must stay secret and that calls are impossible is a CEO fraud tactic that stops you from checking.',
        b3: 'An urgent, secret request for gift card codes is a classic CEO fraud script: secrecy and speed stop you from checking.'
      },
      bad: ['freemail-hub.example']
    },
    {
      id: 'invoice-iso', kind: 'phish', situations: ['none', 'attachment'],
      from: ['Harborline Accounts', 'accounts@harbourline-supply.example'],
      returnPath: 'accounts@harbourline-supply.example',
      hops: [['out8.bulkpost.example', '203.0.113.88']],
      auth: { spf: 'pass', dkim: 'none', dmarc: 'none' }, msgDomain: 'out8.bulkpost.example', mid: 'a77f0310.5521',
      subject: 'Invoice INV-47188 and remittance details',
      body: [
        P('Hello {first},'),
        P('Please find attached invoice INV-47188 for your recent order. Please note that our remittance details have changed; the new bank details are in the attached file.'),
        A('harborline-supply.example/accounts', 'https://harborline-supply.example/accounts')
      ],
      attachments: [{ name: 'INV-47188.iso', type: 'Disc image file', size: '4.2 MB' }],
      tells: {
        sender: 'The sender domain is harbourline-supply.example, but the footer link in this same email points to harborline-supply.example. The sender is a look-alike with an extra letter.',
        'h-from': 'The From domain harbourline-supply.example does not match harborline-supply.example, the supplier address shown in the email\'s own footer link.',
        b2: 'Quietly changing the bank details that invoices are paid into is a classic invoice fraud move.',
        'h-return-path': 'The return path is on the look-alike supplier domain harbourline-supply.example.',
        'h-auth': 'DKIM and DMARC both say none, so nothing proves who sent this. A real supplier would normally sign its mail.',
        a1: 'An .iso disc image is not a normal invoice format. Attackers use it to smuggle malware past scanners.'
      },
      bad: ['harbourline-supply.example']
    },
    {
      id: 'hr-docm', kind: 'phish', situations: ['none', 'attachment'],
      from: ['Tidewater HR', 'hr-notices@' + DOMAIN],
      returnPath: 'hr-notices@' + DOMAIN,
      hops: [['mailer12.relay-hop.example', '203.0.113.77']],
      auth: { spf: 'fail', dkim: 'none', dmarc: 'fail' }, msgDomain: DOMAIN, mid: '09bb7d1c.2084',
      subject: 'Updated 2026 leave policy for your acknowledgement',
      body: [
        P('Dear {first},'),
        P('The leave policy has been revised for the coming year. The full text is attached for your review.'),
        P('Please read the document and confirm that you have understood the changes. Thank you for your cooperation.\nTidewater Human Resources')
      ],
      attachments: [{ name: '2026_Leave_Policy_Update.docm', type: 'Word macro-enabled document', size: '310 KB' }],
      tells: {
        'h-received-1': 'Mail claiming to be from internal HR was handed to our gateway by an outside server (203.0.113.77), not by Tidewater\'s own mail system.',
        'h-auth': 'SPF and DMARC fail: the sending server is not allowed to send mail for tidewater-outfitters.local, so the sender is forged.',
        a1: 'A .docm file is a Word document with macros, a common way to run malicious code. A policy document would be a plain .docx or .pdf.'
      }
    },
    {
      id: 'payroll-bank-details', kind: 'phish', situations: ['none'],
      from: ['Olivia Marsh', 'olivia.marsh@' + DOMAIN],
      replyTo: 'olivia.marsh.payroll@mailbox-direct.example',
      returnPath: 'olivia.marsh@' + DOMAIN,
      hops: [['wh-gw1.' + DOMAIN, '10.20.4.31'], ['mail-int2.' + DOMAIN, '10.20.4.12']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: DOMAIN, mid: '6e20c9f4.3317',
      subject: 'Change to my bank details',
      body: [
        P('Hi {first},'),
        P('I have switched banks and want my salary to go to the new account from this month. Could you update my details before the next payroll run?'),
        P('Reply here and I will send over the new account number. Thanks so much.\nOlivia')
      ],
      attachments: [],
      tells: {
        'h-reply-to': 'The message comes from a real colleague\'s account, but replies are redirected to an outside mailbox. The account may be compromised, and the Reply-To would steer the payroll change to the attacker.',
        b2: 'An unexpected request to redirect salary to new bank details is a classic payroll diversion fraud.',
        b3: 'Asking you to reply for the new account number sends the conversation to the outside Reply-To address, and the attacker gets the payroll change.'
      }
    },
    {
      id: 'shared-budget', kind: 'phish', situations: ['none', 'password'],
      from: ['Dana Ruiz', 'notifications@sharebox-files.example'],
      returnPath: 'notifications@sharebox-files.example',
      hops: [['out2.bulkpost.example', '198.51.100.140']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'out2.bulkpost.example', mid: 'f81a2b6d.4402',
      subject: 'Dana shared "Q3 budget review" with you',
      body: [
        P('Hi {first},'),
        P('Dana from Finance shared a file with you and asked you to review it before the budget meeting.'),
        A('https://files.tidewater-outfitters.local/share/q3-budget-review', 'https://sharebox-files.example/auth?next=q3-budget-review'),
        P('You received this notification because a file was shared with your address.')
      ],
      attachments: [],
      tells: {
        sender: 'The name says Dana Ruiz, a colleague, but the address belongs to an outside file-sharing domain, not tidewater-outfitters.local.',
        'h-from': 'The display name is a person at the company, but the address is on sharebox-files.example, an outside domain.',
        'h-return-path': 'The return path is on sharebox-files.example as well, an outside domain rather than the company\'s.',
        'h-auth': 'The checks pass, but only for sharebox-files.example, an outside domain. A pass does not make a sender a colleague.',
        b3: 'The link text shows a Tidewater address, but the real target is sharebox-files.example, an outside sign-in page.'
      },
      bad: ['sharebox-files.example']
    },
    {
      id: 'parcel-fee', kind: 'phish', situations: ['none', 'password'],
      from: ['Parcel Desk', 'delivery@swiftparcel-track.example'],
      returnPath: 'delivery@swiftparcel-track.example',
      hops: [['mx-a.bulkpost.example', '192.0.2.57']],
      auth: { spf: 'fail', dkim: 'none', dmarc: 'fail' }, msgDomain: 'mx-a.bulkpost.example', mid: '2b95e0aa.9013',
      subject: 'Your parcel could not be delivered',
      body: [
        P('Dear customer,'),
        P('We tried to deliver your parcel today but nobody was available to sign for it.'),
        P('Your parcel will be returned to the sender within 24 hours and a storage fee will apply unless you reschedule now.'),
        A('https://track.swiftparcel.example/parcel/SP-90417', 'https://swiftparcel-track.example/account/login?ref=SP-90417')
      ],
      attachments: [],
      tells: {
        sender: 'The sender domain is swiftparcel-track.example, but the courier\'s name in the link text is swiftparcel.example. The sender is a look-alike.',
        'h-from': 'The From domain swiftparcel-track.example does not match swiftparcel.example, the courier domain shown in the link text.',
        'h-return-path': 'The return path is on swiftparcel-track.example, the look-alike rather than swiftparcel.example.',
        'h-auth': 'SPF and DMARC fail, and DKIM is missing: the sending server is not authorised for this domain, which points to spoofing.',
        b3: 'Threatening a return and a fee within 24 hours is pressure designed to make you click before you think.',
        b4: 'The link text shows track.swiftparcel.example, but the real target is swiftparcel-track.example, a different domain with a login page.'
      },
      bad: ['swiftparcel-track.example']
    },
    {
      id: 'remittance-html', kind: 'phish', situations: ['none', 'attachment'],
      from: ['Remittance Services', 'remit@paybridge-notify.example'],
      replyTo: 'remit-help@paybridge-mail.example',
      returnPath: 'remit@paybridge-notify.example',
      hops: [['out5.paybridge-notify.example', '198.51.100.23']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'out5.paybridge-notify.example', mid: 'd03c5719.6652',
      subject: 'Remittance advice for payment 0042817',
      body: [
        P('Hello {first},'),
        P('A payment has been made to your department. The remittance advice is attached for your records.'),
        P('Let us know if the amount does not match your records.')
      ],
      attachments: [{ name: 'Remittance_Advice.html', type: 'HTML document', size: '18 KB' }],
      tells: {
        'h-reply-to': 'Replies would go to paybridge-mail.example, a different domain from the paybridge-notify.example sender.',
        a1: 'An .html attachment opens a web page locally. Attackers use it to show a fake sign-in form that nothing on the network can inspect.'
      }
    },
    {
      id: 'statement-zip', kind: 'phish', situations: ['none', 'attachment'],
      from: ['Finance Team', 'statements@ledgerline-co.example'],
      returnPath: 'statements@ledgerline-co.example',
      hops: [['smtp.ledgerline-co.example', '203.0.113.19']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'smtp.ledgerline-co.example', mid: '73ea4c08.8120',
      subject: 'Account statement for October',
      body: [
        P('Hello {first},'),
        P('Your October account statement is attached.'),
        P('The password to open the archive is 4417.'),
        P('If you do not recognise any of the entries, please let us know.')
      ],
      attachments: [{ name: 'Statement_Oct.zip', type: FILE_ZIP, size: '1.1 MB' }],
      tells: {
        a1: 'A password-protected ZIP cannot be scanned by mail security, so attackers use it to carry malware past the filters.',
        b3: 'Putting the archive password in the same email is a trick to get you to open a file the scanners could not inspect.'
      }
    },
    {
      id: 'double-extension', kind: 'phish', situations: ['none', 'attachment'],
      from: ['Tidewater Facilities', 'facilities@tidewatter.example'],
      returnPath: 'facilities@tidewatter.example',
      hops: [['out9.bulkpost.example', '192.0.2.201']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'out9.bulkpost.example', mid: '1c8d6f33.2275',
      subject: 'Cleaning and maintenance schedule',
      body: [
        P('Hi {first},'),
        P('The updated cleaning and maintenance schedule for the next quarter is attached. Please check your area.'),
        P('Kind regards,\nFacilities')
      ],
      attachments: [{ name: 'Service_Schedule.pdf.exe', type: 'Application', size: '2.3 MB' }],
      tells: {
        sender: 'The domain is tidewatter.example, a look-alike of Tidewater\'s real domain with a doubled letter.',
        'h-from': 'The From address is on tidewatter.example, not tidewater-outfitters.local.',
        'h-return-path': 'The return path is also on the look-alike domain tidewatter.example.',
        'h-auth': 'The checks pass, but only for tidewatter.example, the attacker\'s own look-alike domain.',
        a1: 'The file name ends in .pdf.exe. It is really a program, and the .pdf part is there to fool you.'
      },
      bad: ['tidewatter.example']
    },
    {
      id: 'ceo-wire', kind: 'phish', situations: ['none'],
      from: ['Graham Holt', 'graham.holt@' + DOMAIN],
      replyTo: 'graham.holt.travel@freemail-hub.example',
      returnPath: 'graham.holt@' + DOMAIN,
      hops: [['mailer31.relay-hop.example', '198.51.100.9']],
      auth: { spf: 'fail', dkim: 'none', dmarc: 'fail' }, msgDomain: DOMAIN, mid: '90ff21d5.4468',
      subject: 'Quick favour',
      body: [
        P('{first},'),
        P('I am about to board and cannot talk. I need you to arrange a payment to a new supplier today. It is urgent and confidential, so please do not discuss it with anyone.'),
        P('Reply with your mobile number and I will send the account details.')
      ],
      attachments: [],
      tells: {
        'h-received-1': 'An email from the CEO\'s internal address was handed to our gateway by an outside server (198.51.100.9), not by our own mail system.',
        'h-auth': 'SPF and DMARC fail: the sending server is not allowed to send for tidewater-outfitters.local, so the CEO\'s address is forged.',
        'h-reply-to': 'The Reply-To is an outside free-mail mailbox, so the reply asked for would go to the attacker, not to the CEO.',
        b2: 'An urgent, confidential payment request that avoids phone calls is a standard CEO fraud script.',
        b3: 'Asking for a personal mobile number and promising account details later moves the victim off company systems so the fraud cannot be checked.'
      }
    },
    {
      id: 'voicemail-html', kind: 'phish', situations: ['none', 'attachment'],
      from: ['Tidewater Phone System', 'voicemail@tidewater-phone.example'],
      returnPath: 'voicemail@tidewater-phone.example',
      hops: [['pbx-gw.voip-relay.example', '203.0.113.150']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'pbx-gw.voip-relay.example', mid: 'be4720c6.7709',
      subject: 'New voicemail message (0:42)',
      body: [
        P('You have a new voicemail.'),
        P('Caller: unknown number\nDuration: 0:42'),
        P('Messages are kept for seven days.')
      ],
      attachments: [{ name: 'Voicemail_0142.html', type: 'HTML document', size: '22 KB' }],
      tells: {
        sender: 'Tidewater\'s phone system would send from tidewater-outfitters.local, but this is tidewater-phone.example, a look-alike domain.',
        'h-from': 'The From address is on tidewater-phone.example, an outside domain using the company name.',
        'h-return-path': 'The return path is on tidewater-phone.example, not the company\'s mail domain.',
        'h-auth': 'The checks pass, but only for tidewater-phone.example, an outside domain that is not the company\'s.',
        a1: 'A voicemail is an audio file. An .html attachment is a web page that will usually show a fake login form.'
      },
      bad: ['tidewater-phone.example']
    },
    {
      id: 'password-expiry-fake', kind: 'phish', situations: ['none', 'password'],
      from: ['IT Service Desk', 'servicedesk@' + DOMAIN],
      returnPath: 'servicedesk@' + DOMAIN,
      hops: [['mailer08.relay-hop.example', '203.0.113.34']],
      auth: { spf: 'fail', dkim: 'none', dmarc: 'fail' }, msgDomain: DOMAIN, mid: '4a63d8e1.1556',
      subject: 'Your password expires in 24 hours',
      body: [
        P('Hello {first},'),
        P('Your network password will expire in 24 hours. Change it now so that you keep your access.'),
        A('https://sso.tidewater-outfitters.local/password', 'https://sso-tidewater-outfitters.example/password'),
        P('IT Service Desk')
      ],
      attachments: [],
      tells: {
        'h-received-1': 'Internal IT mail would be handed over by our own servers, but this came from an outside server (203.0.113.34).',
        'h-auth': 'SPF and DMARC fail, so the server that sent this is not allowed to send mail for tidewater-outfitters.local.',
        b3: 'The link text shows the real single sign-on address, but the target is sso-tidewater-outfitters.example, a look-alike sign-in page.'
      },
      bad: ['sso-tidewater-outfitters.example']
    },
    {
      id: 'esign-redirect', kind: 'phish', situations: ['none', 'password'],
      from: ['SignFast Requests', 'requests@signfast-docs.example'],
      returnPath: 'requests@signfast-docs.example',
      hops: [['out1.signfast-docs.example', '198.51.100.171']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'out1.signfast-docs.example', mid: '85c1ef27.3098',
      subject: 'Document waiting for your signature',
      body: [
        P('Hello {first},'),
        P('A supplier agreement has been sent to you for electronic signature.'),
        A('https://signfast-docs.example/review/8841', 'https://signfast-docs.example.login-secure.example/s/8841'),
        P('This link is unique to you. Please do not forward this email.')
      ],
      attachments: [],
      tells: {
        b3: 'The link text says signfast-docs.example, but the real target is on login-secure.example. The real domain is the last part of the host name, not the first.'
      }
    },
    {
      id: 'expense-docm', kind: 'phish', situations: ['none', 'attachment'],
      from: ['Expense Approvals', 'expenses@bookkeep-pro.example'],
      returnPath: 'expenses@bookkeep-pro.example',
      hops: [['relay2.bookkeep-pro.example', '198.51.100.220']],
      auth: { spf: 'fail', dkim: 'fail', dmarc: 'fail' }, msgDomain: 'relay2.bookkeep-pro.example', mid: '0d97a1b8.5934',
      subject: 'Expense report awaiting your approval',
      body: [
        P('Hi {first},'),
        P('An expense report has been submitted for your approval. The details are in the attached document.'),
        P('Please approve or reject each line in the document.')
      ],
      attachments: [{ name: 'Expenses_Oct_Approval.docm', type: 'Word macro-enabled document', size: '264 KB' }],
      tells: {
        'h-auth': 'SPF, DKIM and DMARC all fail, so nothing confirms that the sender is who it claims to be.',
        a1: 'A .docm file contains macros. An expense report would be a spreadsheet or a PDF, not a macro-enabled Word document.'
      }
    },
    {
      id: 'prize-rewards', kind: 'phish', situations: ['none', 'password'],
      from: ['Tidewater Rewards', 'rewards@tidewater-rewards.example'],
      returnPath: 'rewards@tidewater-rewards.example',
      hops: [['out4.bulkpost.example', '203.0.113.201']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'out4.bulkpost.example', mid: 'e5128a7b.6017',
      subject: 'You have been selected for a staff reward',
      body: [
        P('Congratulations {first}!'),
        P('As a valued member of staff you have been selected to receive a $250 gift voucher.'),
        P('You must claim your reward within 2 hours, or it will be given to someone else.'),
        A('Sign in to claim your voucher', 'https://tidewater-rewards.example/claim/signin')
      ],
      attachments: [],
      tells: {
        sender: 'Tidewater\'s real mail domain is tidewater-outfitters.local. tidewater-rewards.example is an outside domain borrowing the name.',
        'h-from': 'The From address is on tidewater-rewards.example, not on the company\'s own domain.',
        'h-return-path': 'The return path is on tidewater-rewards.example, an outside domain.',
        'h-auth': 'The checks pass, but only for tidewater-rewards.example, an outside domain that is not the company\'s.',
        b3: 'A two-hour deadline on a prize is pressure to make you act before you check.',
        b4: 'The sign-in page is on tidewater-rewards.example, an outside look-alike domain.'
      },
      bad: ['tidewater-rewards.example']
    },

    // ----- safe (alarming, but they check out) -----
    {
      id: 'safe-password-expiry', kind: 'safe', situations: ['none', 'password'],
      from: ['IT Service Desk', 'servicedesk@' + DOMAIN],
      returnPath: 'servicedesk@' + DOMAIN,
      hops: [['it-notify.' + DOMAIN, '10.20.4.15']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: DOMAIN, mid: '31d0ee59.2210',
      subject: 'ACTION REQUIRED: your password expires in 2 days',
      body: [
        P('Hello {first},'),
        P('Your network password will expire in 2 days. If it expires, you will be locked out of email and the VPN until IT resets it.'),
        A('https://sso.tidewater-outfitters.local/password', 'https://sso.tidewater-outfitters.local/password'),
        P('This reminder is sent automatically to everyone whose password is about to expire.\nIT Service Desk')
      ],
      attachments: [],
      real: 'It was sent by Tidewater\'s own IT from the real mail domain, passed SPF, DKIM and DMARC, and the link goes exactly where it says: the company\'s own single sign-on address.'
    },
    {
      id: 'safe-supplier-invoice', kind: 'safe', situations: ['none', 'attachment'],
      from: ['Harborline Supply Accounts', 'accounts@harborline-supply.example'],
      returnPath: 'accounts@harborline-supply.example',
      hops: [['mta2.harborline-supply.example', '198.51.100.31']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'mta2.harborline-supply.example', mid: 'a1096bc2.7845',
      subject: 'OVERDUE: invoice INV-20931 payment reminder',
      body: [
        P('Hello {first},'),
        P('Our records show that invoice INV-20931 is now 14 days overdue. A copy of the invoice is attached for your convenience.'),
        A('https://billing.harborline-supply.example/pay/INV-20931', 'https://billing.harborline-supply.example/pay/INV-20931'),
        P('If you have already paid, please ignore this reminder.\nHarborline Supply, Accounts')
      ],
      attachments: [{ name: 'INV-20931.pdf', type: 'PDF document', size: '148 KB' }],
      real: 'Harborline Supply is a known Tidewater supplier. SPF, DKIM and DMARC all pass for harborline-supply.example, the attachment is a plain PDF and the link goes to the supplier\'s own billing site.'
    },
    {
      id: 'safe-staff-survey', kind: 'safe', situations: ['none'],
      from: ['Tidewater People Team', 'people@' + DOMAIN],
      returnPath: 'people@' + DOMAIN,
      hops: [['hr-notify.' + DOMAIN, '10.20.7.22']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: DOMAIN, mid: '6f7ac1d4.9021',
      subject: 'Your response needed: Staff Survey 2026 closes Friday',
      body: [
        P('Hello {first},'),
        P('The annual Tidewater staff survey closes on Friday and we do not yet have your response. It takes about five minutes and your answers are anonymous.'),
        A('https://pollnest-surveys.example/s/tw-staff-2026', 'https://pollnest-surveys.example/s/tw-staff-2026'),
        P('The survey was announced at Monday\'s all-hands and is linked from the intranet. Questions? Reply to this email.\nPeople Team')
      ],
      attachments: [],
      real: 'It was sent by the People Team from the real company domain and passes SPF, DKIM and DMARC. The survey itself runs on PollNest, the third-party service announced on Monday, and the link goes to the same address it shows.'
    },
    {
      id: 'safe-courier-notice', kind: 'safe', situations: ['none'],
      from: ['Northgate Courier', 'notifications@northgate-couriers.example'],
      returnPath: 'notifications@northgate-couriers.example',
      hops: [['mx.northgate-couriers.example', '192.0.2.88']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: 'mx.northgate-couriers.example', mid: '2e84b9f0.3376',
      subject: 'Delivery attempt unsuccessful: action needed',
      body: [
        P('Hello {first},'),
        P('We tried to deliver parcel TW88213 to Tidewater Outfitters, Goods Inwards, but nobody was able to receive it.'),
        A('https://track.northgate-couriers.example/TW88213', 'https://track.northgate-couriers.example/TW88213'),
        P('We will try again tomorrow. You can also collect from the depot with your tracking number.\nNorthgate Courier')
      ],
      attachments: [],
      real: 'Northgate Courier is the company\'s usual courier. The email passes SPF, DKIM and DMARC for northgate-couriers.example, and the tracking link goes to the same host it shows.'
    },
    {
      id: 'safe-compliance-training', kind: 'safe', situations: ['none', 'password'],
      from: ['People Team', 'people@' + DOMAIN],
      returnPath: 'people@' + DOMAIN,
      hops: [['hr-notify.' + DOMAIN, '10.20.7.22']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: DOMAIN, mid: '7bd5a063.4419',
      subject: 'FINAL REMINDER: complete your compliance training this week',
      body: [
        P('Hello {first},'),
        P('You have not yet completed this year\'s mandatory compliance training. Unfinished training is reported to your manager on Friday.'),
        A('https://learn.tidewater-outfitters.local/courses/annual', 'https://learn.tidewater-outfitters.local/courses/annual'),
        P('It takes about 25 minutes. Thank you.\nPeople Team')
      ],
      attachments: [],
      real: 'It comes from the People Team on the real company domain, passes SPF, DKIM and DMARC, and the link goes to the company\'s own learning site, exactly as written.'
    },
    {
      id: 'safe-access-card', kind: 'safe', situations: ['none'],
      from: ['Facilities', 'facilities@' + DOMAIN],
      returnPath: 'facilities@' + DOMAIN,
      hops: [['fac-notify.' + DOMAIN, '10.20.9.40']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: DOMAIN, mid: '9c36f2a8.6682',
      subject: 'Your building access card will stop working tomorrow',
      body: [
        P('Hello {first},'),
        P('As part of the card system upgrade, all old access cards will stop working at 06:00 tomorrow.'),
        P('Please collect your new card from reception today, and bring your staff ID. There is nothing to click or sign in to.\nFacilities')
      ],
      attachments: [],
      real: 'It was sent by Facilities from the real company domain and passes SPF, DKIM and DMARC. It asks you to collect a card from reception and contains no link or attachment.'
    },
    {
      id: 'safe-signin-alert', kind: 'safe', situations: ['none', 'password'],
      from: ['Tidewater Security Alerts', 'security-alerts@' + DOMAIN],
      returnPath: 'security-alerts@' + DOMAIN,
      hops: [['sec-notify.' + DOMAIN, '10.20.2.8']],
      auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, msgDomain: DOMAIN, mid: 'd8e071b3.1104',
      subject: 'Security alert: new sign-in to your account',
      body: [
        P('Hello {first},'),
        P('We noticed a new sign-in to your account from a device we have not seen before, at 07:48 today.'),
        P('If this was you, no action is needed. If it was not, review your recent activity here.'),
        A('https://sso.tidewater-outfitters.local/activity', 'https://sso.tidewater-outfitters.local/activity')
      ],
      attachments: [],
      real: 'It comes from the company\'s own security alert system on the real domain, passes SPF, DKIM and DMARC, and the activity link goes to the company\'s single sign-on site exactly as written.'
    }
  ];

  // ---------- building one email ----------
  function domainOf(addr) { return addr.split('@')[1]; }
  function hhmm(min) { const m = ((min % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function stamp(min, sec) { return DAY + ' ' + hhmm(min) + ':' + sec + ' +0000'; }

  function authLine(t) {
    const from = domainOf(t.from[1]);
    const mf = domainOf(t.returnPath);
    const d = t.dkimD || from;
    const a = t.auth;
    return MX + '; spf=' + a.spf + ' smtp.mailfrom=' + mf + '; dkim=' + a.dkim + (a.dkim === 'none' ? '' : ' header.d=' + d) +
      '; dmarc=' + a.dmarc + ' header.from=' + from;
  }

  function buildHeaders(t, reporter, recMin) {
    const h = [];
    const add = (id, name, value) => h.push({ id, name, value });
    add('h-return-path', 'Return-Path', '<' + t.returnPath + '>');
    const stampSecs = ['07', '58', '51'];
    t.hops.forEach((hop, i) => {
      const by = i === 0 ? MX : t.hops[i - 1][0];
      add('h-received-' + (i + 1), 'Received',
        'from ' + hop[0] + ' (' + hop[0] + ' [' + hop[1] + ']) by ' + by + ' with ESMTPS id q' + t.mid.slice(0, 5) + i + '; ' +
        stamp(recMin - (i === 0 ? 1 : 2), stampSecs[i] || '45'));
    });
    add('h-auth', 'Authentication-Results', authLine(t));
    add('h-from', 'From', t.from[0] + ' <' + t.from[1] + '>');
    if (t.replyTo) add('h-reply-to', 'Reply-To', '<' + t.replyTo + '>');
    add('h-to', 'To', reporter.name + ' <' + reporter.address + '>');
    add('h-subject', 'Subject', t.subject);
    add('h-date', 'Date', stamp(recMin - 2, '50'));
    add('h-message-id', 'Message-ID', '<' + t.mid + '@' + t.msgDomain + '>');
    return h;
  }

  function fillName(s, reporter) { return s.replace(/\{first\}/g, reporter.name.split(' ')[0]); }

  function buildEmail(t, reporter, situation, note, recMin, index) {
    const body = t.body.map((b, i) => {
      const part = { id: 'b' + (i + 1), kind: b.kind, text: fillName(b.text, reporter) };
      if (b.href) part.href = b.href;
      return part;
    });
    return {
      id: 'm' + (index + 1),
      templateId: t.id,
      kind: t.kind,
      situation,
      reporter,
      note,
      received: hhmm(recMin),
      subject: t.subject,
      sender: { id: 'sender', name: t.from[0], address: t.from[1] },
      headers: buildHeaders(t, reporter, recMin),
      body,
      attachments: t.attachments.map((a, i) => ({ id: 'a' + (i + 1), name: a.name, type: a.type, size: a.size })),
      tells: Object.assign({}, t.tells || {}),
      optionIds: [],
      status: 'new',
      wrongVerdict: false,
      falseAlarms: 0,
      wrongResponses: 0,
      tellFound: null,
      tried: []
    };
  }

  // ---------- drawing an inbox ----------
  function supports(t, s) { return t.situations.includes(s); }
  function hasPair(ts) {
    const pw = ts.filter((t) => supports(t, 'password'));
    const at = ts.filter((t) => supports(t, 'attachment'));
    return pw.some((p) => at.some((a) => a !== p));
  }

  function drawPhish(rng) {
    const pool = TEMPLATES.filter((t) => t.kind === 'phish');
    let chosen = null;
    for (let tries = 0; tries < 50; tries++) {
      chosen = shuffle(rng, pool).slice(0, PHISH_COUNT);
      if (hasPair(chosen)) return chosen;
    }
    const pw = pool.find((t) => supports(t, 'password'));
    const at = pool.find((t) => supports(t, 'attachment') && t !== pw);
    const keep = chosen.filter((t) => t !== pw && t !== at);
    return [pw, at].concat(keep.slice(0, PHISH_COUNT - 2));
  }

  function createInbox(seed) {
    const rng = makeRng(seed);
    const phish = drawPhish(rng);
    const pwT = rng.pick(phish.filter((t) => supports(t, 'password')));
    const atT = rng.pick(phish.filter((t) => supports(t, 'attachment') && t !== pwT));
    const picks = phish.map((t) => ({ t, s: t === pwT ? 'password' : t === atT ? 'attachment' : rng.pick(t.situations) }));
    shuffle(rng, TEMPLATES.filter((t) => t.kind === 'safe')).slice(0, SAFE_COUNT)
      .forEach((t) => picks.push({ t, s: rng.pick(t.situations) }));
    const order = shuffle(rng, picks);
    const staff = shuffle(rng, STAFF);
    let min = FIRST_RECEIVED_MIN;
    const emails = order.map((p, i) => {
      const name = staff[i];
      const parts = name.toLowerCase().split(' ');
      const reporter = { name, address: parts[0] + '.' + parts[1] + '@' + DOMAIN };
      const note = rng.pick(NOTES[p.s]);
      const e = buildEmail(p.t, reporter, p.s, note, min, i);
      e.optionIds = shuffle(rng, p.t.kind === 'phish' ? PHISH_OPTIONS : SAFE_OPTIONS);
      min += 3 + rng.int(13);
      return e;
    });
    return { seed, score: 0, emails, startedAt: null };
  }

  // ---------- playing ----------
  function templateOf(email) { return TEMPLATES.find((t) => t.id === email.templateId); }
  function findEmail(inbox, id) { return inbox.emails.find((e) => e.id === id) || null; }
  function rightOptionId(email) { return email.kind === 'safe' ? 'release' : RIGHT_FOR_SITUATION[email.situation]; }

  function optionWhy(email, optionId) {
    if (email.kind === 'safe') {
      if (optionId === 'release') return templateOf(email).real + SAFE_RELEASE_EXTRA[email.situation];
      return optionId === 'reset' ? SAFE_WHY.reset[email.situation] : SAFE_WHY[optionId];
    }
    return PHISH_WHY[optionId][email.situation];
  }

  function options(email) {
    return email.optionIds.map((id) => ({ id, label: OPTION_LABELS[id] }));
  }

  function verdict(inbox, emailId, choice) {
    const e = findEmail(inbox, emailId);
    if (!e || e.status === 'closed') return { kind: 'closed', delta: 0, why: 'This report is already closed.' };
    if (e.status !== 'new') return { kind: 'not-ready', delta: 0, why: 'The verdict is already in.' };
    const right = choice === e.kind;
    if (right) {
      inbox.score += VERDICT_POINTS;
      e.status = e.kind === 'phish' ? 'evidence' : 'respond';
      return {
        kind: 'right', delta: VERDICT_POINTS,
        why: e.kind === 'phish' ? 'Correct, this is phishing. Now point to the part that gives it away.' : 'Correct, this one is genuine. Now choose what to do about the report.'
      };
    }
    inbox.score -= WRONG_VERDICT_PENALTY;
    e.wrongVerdict = true;
    e.status = e.kind === 'phish' ? 'evidence' : 'respond';
    return {
      kind: 'wrong', delta: -WRONG_VERDICT_PENALTY,
      why: e.kind === 'phish'
        ? 'This is phishing, not safe. Find the part that gives it away, then deal with it.'
        : 'This is a real email, and reporting it as phishing is a false positive. ' + templateOf(e).real
    };
  }

  function pointAt(inbox, emailId, partId) {
    const e = findEmail(inbox, emailId);
    if (!e) return { kind: 'unknown', delta: 0, note: '' };
    if (e.status === 'closed') return { kind: 'closed', delta: 0, note: 'This report is already closed.' };
    if (e.status === 'new') return { kind: 'not-ready', delta: 0, note: 'Give your verdict first.' };
    if (e.status === 'respond') {
      return {
        kind: 'already', delta: 0,
        note: e.kind === 'phish' ? 'You have already found the giveaway. Choose the response.' : 'There is no evidence to find here. Choose the response.'
      };
    }
    const known = partId === 'sender' || e.headers.some((h) => h.id === partId) ||
      e.body.some((b) => b.id === partId) || e.attachments.some((a) => a.id === partId);
    if (!known) return { kind: 'unknown', delta: 0, note: '' };
    if (Object.prototype.hasOwnProperty.call(e.tells, partId)) {
      inbox.score += TELL_POINTS;
      e.tellFound = partId;
      e.status = 'respond';
      return { kind: 'tell', delta: TELL_POINTS, note: e.tells[partId] };
    }
    if (e.tried.includes(partId)) return { kind: 'tried', delta: 0, note: 'You already checked that part.' };
    inbox.score -= FALSE_ALARM_PENALTY;
    e.tried.push(partId);
    e.falseAlarms++;
    return { kind: 'false-alarm', delta: -FALSE_ALARM_PENALTY, note: 'That part looks ordinary. Keep looking.' };
  }

  function respond(inbox, emailId, optionId) {
    const e = findEmail(inbox, emailId);
    if (!e || e.status === 'closed') return { kind: 'closed', delta: 0, why: 'This report is already closed.' };
    if (e.status !== 'respond') return { kind: 'not-ready', delta: 0, why: 'Finish the earlier steps first.' };
    if (!e.optionIds.includes(optionId)) return { kind: 'unknown', delta: 0, why: '' };
    const why = optionWhy(e, optionId);
    if (optionId === rightOptionId(e)) {
      inbox.score += RESPONSE_POINTS;
      e.status = 'closed';
      return { kind: 'correct', delta: RESPONSE_POINTS, why };
    }
    inbox.score -= WRONG_RESPONSE_PENALTY;
    e.wrongResponses++;
    return { kind: 'wrong', delta: -WRONG_RESPONSE_PENALTY, why };
  }

  // ---------- summary ----------
  function partLabel(e, partId) {
    if (partId === 'sender') return 'Sender line';
    const h = e.headers.find((x) => x.id === partId);
    if (h) return 'Header: ' + h.name;
    const b = e.body.find((x) => x.id === partId);
    if (b) {
      if (b.kind === 'link') return 'Link: "' + b.text + '"';
      const one = b.text.replace(/\s+/g, ' ');
      return 'Paragraph: "' + (one.length > 48 ? one.slice(0, 45) + '...' : one) + '"';
    }
    const a = e.attachments.find((x) => x.id === partId);
    return a ? 'Attachment: ' + a.name : partId;
  }

  function gradeFor(accuracy) {
    for (const [min, g] of GRADES) if (accuracy >= min) return g;
    return 'F';
  }

  function summary(inbox, elapsedMs) {
    const items = inbox.emails.map((e) => {
      const credit = Math.max(0, 1 -
        (e.wrongVerdict ? (e.kind === 'phish' ? MISSED_PHISH_COST : FALSE_POSITIVE_COST) : 0) -
        escalating(e.falseAlarms, ALARM_FIRST_COST, ALARM_NEXT_COST) -
        escalating(e.wrongResponses, RESPONSE_FIRST_COST, RESPONSE_NEXT_COST));
      const right = rightOptionId(e);
      return {
        id: e.id, subject: e.subject, kind: e.kind, situation: e.situation, credit,
        wrongVerdict: e.wrongVerdict, falseAlarms: e.falseAlarms, wrongResponses: e.wrongResponses,
        tells: Object.keys(e.tells).map((partId) => ({ partId, label: partLabel(e, partId), explanation: e.tells[partId] })),
        rightOptionLabel: OPTION_LABELS[right],
        rightWhy: optionWhy(e, right)
      };
    });
    const accuracy = items.reduce((s, i) => s + i.credit, 0) / items.length;
    const out = {
      score: inbox.score,
      grade: gradeFor(accuracy),
      accuracy,
      total: items.length,
      clean: items.filter((i) => i.credit === 1).length,
      items
    };
    if (elapsedMs !== undefined) out.elapsedMs = elapsedMs;
    return out;
  }

  const PhishInbox = {
    COMPANY, DOMAIN, INBOX_SIZE, PHISH_COUNT, SAFE_COUNT, TEMPLATES, GRADES, NOTES,
    createInbox, verdict, pointAt, respond, summary, options, rightOptionId
  };

  if (typeof window !== 'undefined') window.PhishInbox = PhishInbox;
  if (typeof module !== 'undefined' && module.exports) module.exports = PhishInbox;
})();
