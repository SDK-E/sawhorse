# What changed in sawhorse

## 0.93.0

- an add-on says who asks with a key of its own, for what calls by itself: a sensor or a till (#159)

## 0.92.0

- **Important.** Tables look different: text now stands at the start of its column, and numbers and amounts at the end. Until now every column after the first stood at the end. Look at your tables once. A column of your own says end: true or false.
- history: false for measurements and logs, tables with text at the start and numbers at the end, useRegion (#158)

## 0.91.0

- groups by the hour with the lowest, average and highest, many records at once, dates as where the reader lives, and styles from the first moment in development (#157)

## 0.90.1

- **Important.** Security: upgrade if people make keys for programs (auth: { apiKeys: true }). From 0.11.0 on, such a key could do more than was chosen for it: at an address of an add-on, yours or ours, that did not look at the key's actions itself, it counted as the whole person. That was so for reading and sending files too. Now an address refuses these keys until it says what they have to be for: whoAsks("list-place"). Actions, lists, agents and workflows always kept to what was chosen. What to do: upgrade sawhorse and your add-ons together (calendar-feeds, no-robots, pdf, search and spreadsheets have a new version), then name what a key must be for wherever a program of yours uses such an address (sawhorse docs add-ons). A program that sends files needs begin-upload in its key, and one that reads them list-stored-file.
- a program's key does only what was chosen for it, at every address, files too (#156)

## 0.90.0

- **Important.** On a phone, the name you give to AppShell now stands above each page. Until now it was only seen on a wide screen.
- pnpm sawhorse live shows what runs on your server and what went wrong there (#155)

## 0.89.1

- A choice whose value is empty is marked as chosen, such as As the device in DarkModePicker (#154)

## 0.89.0

- A built project keeps beside it what each place in its scripts was before, so that an error in a browser leads to your line; no address leads there (#153)

## 0.88.1

- Colors of a project that are written with light-dark() follow DarkModePicker too, from the first line of the page on (#152)

## 0.88.0

- DarkModePicker lets a visitor choose light, dark, or as their device is set, and the server draws the page that way at once (#151)

## 0.87.0

- **Important.** A picture that a formatted text shows is now kept with its record. Until now it was seen as unused: readers could not open it, and it was deleted after 30 days. Upgrade soon if your texts show pictures that were sent to your own project.
- A picture in a formatted text is kept with its record, and whoever may read the record sees it (#150)

## 0.86.0

- **Important.** A time of a record is now written 2027-01-05T18:00:00.000Z, as JavaScript writes it. Before, a model gave 2027-01-05T18:00:00+00:00. What you show and count with stays the same. Look at places that keep or compare the text itself: a time you put into another text, into a list or a group, into a key, or into a saved filter of your own still has the old form and is no longer equal to the new one. Compare such times with new Date(time).getTime(), or write the kept ones again once. Reminders that wait are not touched.
- Times of a record have one form everywhere, a job knows the moment it runs for, and nothing is shipped whose mail can't leave (#149)

## 0.85.2

- **Important.** Files named inside a list or a group, such as field.list(field.image()), were not counted as used before 0.85.0: the nightly clean-up would remove an uploaded one 30 days after it first found it, and only the person who sent it could open it. Upgrade before 30 days have passed since the first upload there, and nothing is lost. An id kept as plain text still isn't counted: make it field.file() or field.image().
- The warning about files in lists and groups stands in the list of changes (#148)

## 0.85.1

- An upgrade says first what people have to know (#147)

## 0.85.0

- Several files in one field, examples copied by a command, and add-ons in the docs command (#146)

## 0.84.0

- One line says where a project lives, and refusals speak the visitor's language (#145)

## 0.83.0

- The documentation answers with the helper in a few lines (#142)

## 0.82.0

- Say what you want to do, and the documentation shows the helper (#141)

## 0.81.2

- A page that was asked for before is drawn once (#140)

## 0.81.1

- While a page is drawn, all it needs is asked for side by side (#139)

## 0.81.0

- Your own settings for the server go along with sawhorse ship (#138)

## 0.80.1

- What an add-on needs beside the server comes along into a built project (#137)

## 0.80.0

- An add-on can bring a way to sign in, and three new ones are in the docs (#136)

## 0.79.0

- upgrade names the places where useAsk gives null since 0.78 instead of undefined; reminders, limits and locks (#135)

## 0.78.0

- pages that wait and recover by themselves, and helpers for forms, models, words, colors and files (#134)

## 0.77.0

- helpers for calendars, tax, currencies and units (#133)

## 0.76.0

- helpers for what people type, and the page about voice (#132)

## 0.75.0

- 90 helpers in one import, and a command that finds what you wrote by hand (#131)

## 0.74.0

- an add-on can hear and speak in every chat, and the docs tell how search works (#130)

## 0.73.4

- the docs tell how maps work (#129)

## 0.73.3

- upgrade never takes a version that did harm (#128)

## 0.73.2

- files of a database from before open again after an upgrade (#127)

## 0.73.1

**Don't use this version.** Nobody can open a stored file of a database that was there before.

- secondTry is in sawhorse/react, as the docs say (#126)

## 0.73.0

**Don't use this version.** Nobody can open a stored file of a database that was there before.

- an add-on can look at a request first, and ask for something to be done before (#125)

## 0.72.1

**Don't use this version.** Nobody can open a stored file of a database that was there before.

- what somebody waits for goes first, and new indexes keep nobody from signing in (#124)

## 0.72.0

- the build names the file that sends the server to browsers (#123)

## 0.71.0

- packages with native code or files of their own work in a built server (#122)

## 0.70.0

- pages that ask the database once, and long lists ten times faster (#121)

## 0.69.0

- lists that stay fast, and answers that stay up to date (#120)

## 0.68.0

- a job that breaks while you build stands in the terminal (#119)

## 0.67.0

- sums on a page, and add-ons hear what happens (#118)

## 0.66.0

- a list never gives fewer than there are without a word (#117)

## 0.65.0

- an organization can have more than a hundred members, and a file is open only while somebody reads it (#116)

## 0.64.2

**Don't use this version.** A file that is opened and not read to its end stops the program after a while.

- a lost picture no longer ends the program, and a new project's first page is loaded once (#115)

## 0.64.1

- a page that asks for itself, or without end, no longer keeps the server busy (#114)

## 0.64.0

- a table sorts by a press on a column, and filters stand above it (#113)

## 0.63.1

- pages that hold on to the rows of a list are drawn again, such as all pages of a project with settings (#112)

## 0.63.0

- an add-on answers at addresses outside of /api and knows the pages of the project (#111)

## 0.62.0

- a list says when there are more, goes on where it stopped, and gives all when asked (#110)

## 0.61.0

- answers tell a browser to be careful, and an add-on receives 1 MB unless it says more (#109)

## 0.60.2

- a page finds out once who is looking, however much it asks for (#108)

## 0.60.1

- links of a project joined at the root stay on this computer (#107)

## 0.60.0

- a mail to somebody without an account is in a language that was given (#106)

## 0.59.19

- a page asks for a few files at once, not for hundreds (#105)

## 0.59.18

- pages of a project joined at the root are found again (#104)

## 0.59.17

- a page loads only its own styles, and finds its links at once (#101)

## 0.59.16

- the newest core, people and messages (#103)

## 0.59.15

- each part of a project may have languages of its own (#102)

## 0.59.14

- a page loads only the words of its own project and the main one (#100)

## 0.59.13

- the README opens with the drawn name and an agent asking for a yes (#99)

## 0.59.12

- a page may bring its own icon for the tab, and Markdown in public is served as text (#98)

## 0.59.11

- a page asks for all its scripts at once, and can be pressed a fifth sooner on a slow phone (#97)

## 0.59.10

- a list that several parts of a page show is asked for once (#96)

## 0.59.9

- a page takes only what it uses, less than half the script before it can be pressed (#95)

## 0.59.8

- parts of a page that want to know the same ask once (#94)

## 0.59.7

- the page of one visitor never begins with what another asked for (#93)

## 0.59.6

- a page asks at once what it asked for the last time (#92)

## 0.59.5

- the newest parts (#90)

## 0.59.4

- a page knows what stands after the question mark while the server draws it (#89)

## 0.59.3

- the newest parts (#88)

## 0.59.2

- the first page leads to the documentation (#87)

## 0.59.1

- the newest parts (#86)

## 0.59.0

- a mail comes in the name of whoever writes, and mails that come in have their page (#85)

## 0.58.1

- an upgrade knows the parts by their whole names (#84)

## 0.58.0

- people() finds somebody by mail address (#83)

## 0.57.4

- the packages say where their public code lies (#81)

## 0.57.3

- a yes or no that isn't given stays as it was (#82)

## 0.57.2

- the core stands once in the package, at 0.44.2 (#80)

## 0.57.1

- some fields of a model, made partial, stay away when they aren't given (#79)

## 0.57.0

- files say how much one person may keep, and each of their limits may be a function (#78)

## 0.56.0

- open source, under the MIT licence (#77)

## 0.55.3

- an upgraded project gets the core that belongs to its version (#76)

## 0.55.2

- in tests, whoever switches to an organization acts for it from then on (#72)

## 0.55.1

- names and comments that a newcomer understands (#74)

## 0.55.0

- an agent may see what its person sees, asPerson (#75)

## 0.54.0

- a project says which of its pages are translated (#73)

## 0.53.0

- what is typed, pressed or sent before a page lives is kept (#71)

## 0.52.1

- a new project starts with today's account pages (#70)

## 0.52.0

- an add-on may add to signing in, and docs for the login of other programs (#69)

## 0.51.1

- what an agent reads before a thought lets go of the database (#68)

## 0.51.0

- pictures as wide as the screen needs, and a page for an address with nothing behind it (#59)

## 0.50.4

- an upgrade lists what is new once for all joined projects, and earlier versions have a way to it (#67)

## 0.50.3

- a live project with a real model no longer loads the stand-in (#66)

## 0.50.2

- a library that reads a file of its own finds it in the built program (#64)

## 0.50.1

- brings the newest core, messages and agents, which the docs of 0.48 already speak of (#65)

## 0.50.0

- sawhorse upgrade takes a project to the newest version and says what changed for it (#61)

## 0.49.0

- a conversation in a look of one's own, and rules of the project for what an assistant may do (#63)

## 0.48.0

- tests send headers and leave out what has a default, say what failed by itself, and docs for calling another company (#62)

## 0.47.0

- a project in another finds its own folders of skills and documents (#60)

## 0.46.0

- sawhorse ship puts a project on a server of one's own (#57)

## 0.45.0

- records that are written for good (#58)

## 0.44.0

- skills, several agents, answers from documents, and an answer once more (#56)

## 0.43.0

- starters with sign-in bring the pages for people's accounts (#55)

## 0.42.0

- make list writes a model with its page, and what a model can do is handed on in one line (#54)

## 0.41.1

- a test or a list beside dev leaves the page of the project alone (#53)

## 0.41.0

- signing in once more before something grave, passkeys, and an add-on may stand in the project's frame and speak its languages (#52)

## 0.40.0

- a database that isn't there is said in words, and the window's line of time in one piece (#51)

## 0.39.0

- money limits, files, memory, long talks and tools of other services for agents (#50)

## 0.38.1

- several models of a project can have noOverlap (#49)

## 0.38.0

- starters bring a first test and sample data (#48)

## 0.37.0

- sawhorse eval says how good an agent is and what became worse (#46)

## 0.36.0

- a terminal that is pleasant to read, and mistakes in plain words (#47)

## 0.35.1

- an add-on that two joined projects have is one add-on (#45)

## 0.35.0

- the window stands where there is no page yet, and shows records, forms and a line of time (#44)

## 0.34.0

- tests, sample data and a console for a project, and the history of a record on a page (#42)

## 0.33.0

- a layout knows which page it stands around, also while the server draws it (#43)

## 0.32.0

- several languages from a folder of words (#41)

## 0.31.0

- five projects to begin with: a web app, an agent, an API, a website, or empty (#40)

## 0.30.0

- who somebody is comes with their picture and their organization, and signing in speaks the language of the visitor (#39)

## 0.29.0

- what strangers wrote gives an agent no orders, and each person chooses what it may do (#38)

## 0.28.1

- a page that meets a release loads again by itself, and sendFile for pages of your own (#36)

## 0.28.0

- a model says with one word that it is searched (#37)

## 0.27.0

- a Markdown file is a page, and the next page arrives whole (#35)

## 0.26.0

- linked records, bookings that never overlap, money with its currency, and migrate shows table changes before they run (#34)

## 0.25.0

- a first project, step by step, and jobs can be run from the terminal (#33)

## 0.24.0

- names for models, several in a row, makers at an address of one's own (#32)

## 0.23.1

- a schedule from a setting no longer stops the start (#31)

## 0.23.0

- a whole project can stand inside another one (#30)

## 0.22.0

- roles, limits, schedules and instructions may change while the project runs (#29)

## 0.21.0

- pages arrive with their words, their title and their description (#28)

## 0.20.0

- a pressed link changes the page inside the frame, and what goes on in the frame stays (#27)

## 0.19.0

- ONLY=pages and ONLY=work start pages and background work apart (#26)

## 0.18.0

- two projects stand on one PostgreSQL with ordinary accounts (#25)

## 0.17.2

- start says first where the private packages are (#24)

## 0.17.1

- an add-on hears the address where the project really stands (#23)

## 0.17.0

- what a dead program held goes on after about four seconds (#22)

## 0.16.1

- a page one left lets go of its live lines (#21)

## 0.16.0

- people says who somebody is, one frame around all pages, and Waiting shows what waits for my yes (#20)

## 0.15.1

- the documentation says how to add admin pages (#19)

## 0.15.0

- an add-on brings pages of its own, and a second copy of the framework says so (#18)

## 0.14.0

- chats are an add-on, and any add-on can bring a way to reach people (#17)

## 0.13.0

- inner words of an unexpected error stay inside, and agents have a longest thought (#16)

## 0.12.0

- files that belong to records, with uploads that go on after a lost line (#15)

## 0.11.0

- a door for add-ons, and pages in the visitor's language (#14)

## 0.10.1

- a limit holds for guests who throw away their cookie (#13)

## 0.10.0

- useAction, limits, forgetting a person, and a start that always takes the newest version (#12)

## 0.9.0

- notify, inbox, mail, push and chats (#11)

## 0.8.0

- webhooks, style files pass the check, and parts 0.8.0 (#10)

## 0.7.0

- a live project rests at 80 MB at most, and useUser gives the roles (#9)

## 0.6.0

- jobs, listeners and workflows, the API's description and MCP (#8)

## 0.5.0

- **Breaks the door.** sign-in from the start, with the page /sign-in, roles, organizations, keys and mail in the configuration (#7)

## 0.4.0

- **Breaks the door.** the smaller kit, with its names, forms and tables from models (#6)

## 0.3.1

- the addresses of a project come from core (#5)

## 0.3.0

- models: src/models, lists on pages that change by themselves, undo and asProject (#4)

## 0.2.1

- the container may write where its data goes, and says whether it is well (#3)

## 0.2.0

- a plain address for what only reads, and a page with every part (#2)

## 0.1.0

- from an empty folder to an agent that answers (#1)
