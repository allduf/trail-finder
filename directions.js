// Which way a trail is ridden (alex: "find trail direction ... if you dont know put bothways"), for trail details and
// Plan a route (planner.js). Sources, best first:
//   hand  a rider or a local source (club, town, forum) says so: HAND below, with who said it and where
//   wh    Whistler's open trail data, csrd Columbia Shuswap's (scripts/build-directions.mjs, when they carry a direction)
//   osm   its OpenStreetMap tags (oneway, oneway:bicycle, mtb:type, incline, downhill, mtb:scale:uphill)
//   name  its name says so ("... Climb", "Uptrack", "... DH", "Descent")
//   same  another piece of the same named trail, joined to it, has a direction (nightly build only)
//   none  nothing says: both ways
// The nightly build (scripts/build-directions.mjs, data/directions.json) runs the same rules on every trail of the region
// and adds what needs the whole zone or the terrain: same-name pieces, local open data, and which end is up (the slope,
// only to point a climb, a descent or a one-way trail the right way, never to decide that a trail is one).
//
// window.tfDir = { of(tags, geom, id) -> { dir, along, src, why }, onChange(fn), rules(tags, geom), HAND }
//   dir: climb (ridden up), down (ridden down), oneway (one way only, not up or down), both (either way; the default)
//   along: 1 ridden from the first point of geom to the last, -1 the other way, 0 not known (both ways, or the slope
//          tells: a climb goes up, a descent goes down)
(function (root) {
  // Trails whose direction a rider or a local source gives, for trails OpenStreetMap doesn't tag. Matched by name
  // (any piece, case and accents aside) within r metres of c. Remove one once OpenStreetMap has it.
  // No other trail map site: their terms don't allow copying.
  const HAND = [
    { name: "Into The Mystic", c: [50.111, -123.045], r: 4000, dir: "climb", who: "alex, who rides it", note: "a climbing trail (Whistler)" },
    { name: "Upstream", c: [49.79, -123.099], r: 3000, dir: "climb", who: "alex, who rides it", note: "a climbing trail (Squamish)" },   // alex 2026-12-21: rides it as a climb
    // alex 2026-12-22 ("double check all the uphill trail"): the club's own page says one way, uphill; nothing on the map said so.
    // alex 2026-12-22 ("add all", from the list of trails local sources describe as climbs but nothing marked as one).
    { name: "Farside", c: [50.0818, -123.0363], r: 1500, dir: "climb", who: "WORCA", where: "worca.com, September 2026", note: "the climb of WORCA's Far Out and Flashback adaptive loop (Whistler)" },
    { name: "Darwin's", c: [50.1156, -123.0029], r: 1500, dir: "climb", who: "WORCA", where: "worca.com, October 2023", note: "with Sirloin, a westside climbing route above Stonebridge (Whistler)" },
    { name: "Sirloin", c: [50.1155, -122.9998], r: 1500, dir: "climb", who: "WORCA", where: "worca.com, October 2023", note: "with Darwin's, a westside climbing route above Stonebridge (Whistler)" },
    { name: "Jack's", c: [49.776, -123.1199], r: 2500, dir: "climb", who: "Tourism Squamish", where: "exploresquamish.com", note: "used as a climb from Perth Road into Alice Lake Park, and also ridden down (Squamish)" },
    { name: "Tamarack", c: [49.0404, -117.8034], r: 2500, dir: "climb", who: "the Kootenay Columbia Trails Society", where: "kccts.wildapricot.org", note: "the climb into the Malde Creek trails (Rossland)" },
    { name: "Apex Trail", c: [49.9115, -119.4839], r: 1500, dir: "climb", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a climb with switchbacks on Knox Mountain (Kelowna)" },
    { name: "Royal Assent", c: [50.1661, -119.2085], r: 2000, dir: "climb", who: "the Greater Vernon trail map", where: "trails.tourismvernon.com", note: "a climb to My Crowning Achievement and Upper Ed, with a descent over its last third (Vernon)" },
    // alex 2026-12-22 ("Search and add arrows"): trails a club, a trail society or a tourism office calls a climb.
    { name: "50 Shades More", c: [49.7754, -123.1122], r: 1500, dir: "climb", who: "Tourism Squamish", where: "exploresquamish.com, June 2026", note: "with 50 Shades of Green, an uphill-only climbing trail above Alice Lake (Squamish)" },
    { name: "Piece of Cake", c: [50.0963, -123.0047], r: 1500, dir: "climb", who: "WORCA", where: "worca.com, September 2019", note: "a climbing trail on the west side (Whistler)" },
    { name: "Lower Griffen", c: [49.3558, -123.0329], r: 1500, dir: "climb", who: "the NSMBA", where: "nsmba.ca, December 2013", note: "an ascending-only trail for bikes, built with the District of North Vancouver (Mount Fromme)" },
    { name: "Good Sir Martin Trail", c: [49.332, -122.9832], r: 1500, dir: "climb", who: "the NSMBA", where: "nsmba.ca, July 2015", note: "a climbing-only trail for bikes from Penny Lane to the Baden Powell trail (Mount Seymour)" },
    { name: "Too Much Info", c: [50.0879, -120.7462], r: 2000, dir: "climb", who: "Mountain Biking BC", where: "mountainbikingbc.ca, June 2017", note: "with Lone Pine, the climbing route from the base of Iron Mountain (Merritt)" },
    { name: "Lone Pine", c: [50.0792, -120.7379], r: 2000, dir: "climb", who: "Mountain Biking BC", where: "mountainbikingbc.ca, June 2017", note: "with Too Much Info, the climbing route from the base of Iron Mountain (Merritt)" },
    { name: "Pneuma", c: [50.8901, -114.7468], r: 4000, dir: "climb", who: "the Moose Mountain Bike Trail Society", where: "mmbts.com", note: "the climbing route to the Moose Mountain trails (Bragg Creek)" },
    { name: "Road to Gondor", c: [50.885, -114.7754], r: 2000, dir: "climb", who: "the Moose Mountain Bike Trail Society", where: "mmbts.com", note: "a singletrack climbing trail to the upper descents (Bragg Creek)" },
    { name: "Sisyphus", c: [51.0194, -118.2542], r: 2000, dir: "climb", who: "Tourism Revelstoke", where: "seerevelstoke.com, November 2024", note: "the climb trail on Boulder Mountain (Revelstoke)" },
    { name: "Sunnyside Up", c: [50.9305, -118.1413], r: 1500, dir: "climb", who: "the Revelstoke Cycling Association", where: "bikerevelstoke.org", note: "a purpose-built climbing trail, one way uphill (Revelstoke)" },
    // Tagged one-way on OpenStreetMap but drawn bottom to top, so the tag reads as a climb: wrongWay drops the tag's way and
    // the slope points it (scripts/build-directions.mjs).
    { name: "Sabertooth Horse", c: [50.085, -122.966], r: 1500, dir: "down", wrongWay: true, who: "alex, who rides it", note: "a Whistler Bike Park descent in Creekside, mapped the wrong way round" },
    { name: "Captain Safety", c: [50.089, -122.959], r: 1500, dir: "down", wrongWay: true, who: "alex, who rides it", note: "a Whistler Bike Park descent in Creekside, mapped the wrong way round" },
    // Whistler Bike Park: every trail on the park's map is ridden down. These ones read as both ways or as one-way only.
    ...["1199", "Blue Velvet", "Una Moss", "Sidetrack", "Southpark", "Earth Circus", "Samurai Pizza Cat", "World Cup Singletrack",
      "Dwayne Johnson", "Shady Acres", "Bengal Bear", "Lower Joyride", "Todd", "Rippin' Rutabaga", "Pines Del Mar", "Dirt Merchant",
      "Duffman", "Freight Train", "Upper Freight Train", "Drop in Clinic", "Lower No Joke", "Line of Control", "Karate Monkey",
      "Wednesday Night Delight", "Lower A-Line", "Naughty Hands", "Lower Ez Does It"].map((name) => ({ name, c: [50.095, -122.965], r: 4500,
      dir: "down", who: "the Whistler Mountain Bike Park map (2026)", where: "whistler.com", note: "a Whistler Bike Park descent" })),
    ...["Aggravated Assault", "Alternate Flight Pattern", "Bicycle Thief", "Case Closed", "Cats Pyjamas", "Kodiak Karnage", "Neverland",
      "Phat Larry's", "Playground", "Rubber Ducky", "Rumplestumpskin", "TNT Lower", "TNT Upper", "Trac III", "Will Power", "Ben's Big Rig",
      "Deer Trail", "Duff Dynasty", "Eville", "Lil' Miss Buffit", "GT Racer", "Holo Bike", "Mr. Berms", "Top Gun"].map((name) => ({ name,
      c: [49.462, -115.1], r: 3500, dir: "down", who: "Fernie Alpine Resort's bike park trail list (2026)", where: "skifernie.com", note: "a Fernie bike park descent" })),
    ...["Chainsaw Mullet", "Comet Trail", "Dog's Downhill", "Double Dog", "Flow", "Gnar", "Jedi Mind Trick", "LTG", "Paradise", "Pipe Dream",
      "Rockstar", "Shazam", "Snake Pit", "Super Star", "SuperStar"].map((name) => ({ name, c: [50.37, -119.05], r: 2500, dir: "down",
      who: "the SilverStar Bike Park downhill map", where: "gobybikebc.ca", note: "a SilverStar Bike Park descent (no uphill riding on its downhill trails)" })),
    ...["Easy Wind", "Level Up", "Stella Blue", "Sugar", "Smooth Smoothie"].map((name) => ({ name, c: [50.895, -119.895], r: 2500, dir: "down",
      who: "Sun Peaks Resort's bike trail status", where: "sunpeaksresort.com", note: "a Sun Peaks bike park descent" })),
    ...["Ace of Spades", "Bermslang", "Black Mamba", "Bumble Bee", "Catapult Ranch", "Dark Roast", "Easy Steezy", "Gecko", "Home Run", "It's So Easy",
      "Knockout", "Lightning Strike", "Mop Up", "Nessy", "Pry Bar", "Rock Hammer", "Rocket Science", "Shark Fin Soup", "Squirts"].map((name) => ({ name,
      c: [49.73, -118.927], r: 2000, dir: "down", who: "Big White's bike park trail chart", where: "bigwhite.com", note: "a Big White bike park descent" })),
    ...["Let It Ride", "Rocking Horse", "Mercy Me", "Sanchez", "Bazooka Joe", "Stiffy", "Rusty Cage", "Hell's Bells", "Look Out", "Quadzilla", "Bender",
      "Get In Line", "Moose Powder", "Crazy Train", "Insanity", "Punnisher"].map((name) => ({ name, c: [50.448, -116.235], r: 2500, dir: "down",
      who: "Panorama's 2024 DH trail map", where: "panoramaresort.com", note: "a Panorama bike park descent" })),
    ...["Big Easy", "Pipe Wrench"].map((name) => ({ name, c: [50.958, -118.15], r: 3000, dir: "down",
      who: "Revelstoke Mountain Resort's bike park map", where: "revelstokemountainresort.com", note: "a Revelstoke bike park descent" })),
    { name: "Take It Easy", c: [50.958, -118.15], r: 3000, dir: "climb", who: "Revelstoke Mountain Resort's bike park map", where: "revelstokemountainresort.com",
      note: "the Take It Easy Climb, a climbing trail at Revelstoke Mountain Resort" },
    ...["BBQ Jello", "Double Jeopardy", "Haircut Rabbit", "Pandamonium", "Squirrely Dan", "Tender Vittles", "Toad's Salami"].map((name) => ({ name,
      c: [51.079, -114.218], r: 1500, dir: "down", who: "WinSport's 2026 summer trail map", where: "winsport.ca", note: "a WinSport bike park descent (Calgary)" })),
    ...["Devil's Disco", "Easy Rider", "Skills Zone", "Superberm", "Buffalo Jump", "Jump Zone", "Claim Jumper", "Swamp Donkey", "L.Y.M", "Trappers Trail",
      "Road Runner", "Blaster", "Rangoon", "Magic Carpet Ride", "Kranky Pants", "Upper Kranky Pants", "Time Travel", "Rock n Roll", "Paint Chipper",
      "Pioneer", "Stickrock", "Peep Show", "Training Wheels", "Dragon Chaser", "Northern Lights", "Chute to View", "Rock Garden", "Dirt Devil",
      "Gale Force", "Pipestone", "As the Crowe Flies"].map((name) => ({ name, c: [51.29, -117.06], r: 3000, dir: "down",
      who: "Kicking Horse's bike park map and trail report", where: "kickinghorseresort.com", note: "a Kicking Horse bike park descent" })),
    { name: "Excalibur", c: [51.278, -117.084], r: 1500, dir: "climb", who: "Kicking Horse's bike park map", where: "kickinghorseresort.com",
      note: "the Kicking Horse bike park's uphill-only trail" },
    // Vancouver Island local sources (2026-11-28): club news and official park maps say which way these are ridden.
    { name: "Sobo No Michi", c: [49.5986, -125.0485], r: 1600, dir: "climb", who: "United Riders of Cumberland (2020)", where: "unitedridersofcumberland.com", note: "UROC's ascent-only climbing trail (Cumberland)" },
    { name: "Sobo No Michi - Climbing Trail - Upper", c: [49.5986, -125.0485], r: 1600, dir: "climb", who: "United Riders of Cumberland (2020)", where: "unitedridersofcumberland.com", note: "UROC's ascent-only climbing trail (Cumberland)" },
    { name: "Above and Beyond", c: [49.5934, -125.0739], r: 1000, dir: "climb", who: "United Riders of Cumberland's EPIC 979 page (2026)", where: "unitedridersofcumberland.com", note: "a climbing trail on the EPIC 979 route (Cumberland)" },
    { name: "90s Jank", c: [48.5323, -123.4729], r: 1000, dir: "down", who: "the South Island Mountain Bike Society (2021)", where: "simbs.com", note: "a black diamond descent (Hartland, Victoria)" },
    { name: "Centerfold", c: [48.5309, -123.4663], r: 1000, dir: "climb", who: "the South Island Mountain Bike Society (2022)", where: "simbs.com", note: "a climb toward the top of Switchback (Hartland, Victoria)" },
    { name: "Switchback", c: [48.5322, -123.4716], r: 1000, dir: "climb", who: "the South Island Mountain Bike Society (2022)", where: "simbs.com", note: "a black-rated climb (Hartland, Victoria)" },
    { name: "Raven Trail", c: [48.4143, -123.6692], r: 1000, dir: "down", who: "the Capital Regional District's Sea to Sea park map (2022)", where: "crd.ca", note: "a down-only mountain bike trail (Sea to Sea Regional Park)" },
    { name: "Double D", c: [48.7863, -123.6246], r: 1000, dir: "down", who: "the Mount Tzouhalem Forest Reserve map (2023)", where: "northcowichan.ca", note: "a bike-only flow descent (Mount Tzouhalem, North Cowichan)" },
    { name: "Loam Line", c: [48.7947, -123.6131], r: 1300, dir: "down", who: "the Mount Tzouhalem Forest Reserve map (2023)", where: "northcowichan.ca", note: "a bike descent (Mount Tzouhalem, North Cowichan)" },
    { name: "Resurrection", c: [48.791, -123.6287], r: 1100, dir: "down", who: "the Mount Tzouhalem Forest Reserve map (2023)", where: "northcowichan.ca", note: "a downhill-only bike trail (Mount Tzouhalem, North Cowichan)" },
    { name: "Rocky Mountain Ridge", c: [48.7745, -123.6214], r: 1000, dir: "down", who: "the Mount Tzouhalem Forest Reserve map (2023)", where: "northcowichan.ca", note: "listed for downhill riding (Mount Tzouhalem, North Cowichan)" },
    { name: "Twist & Shout", c: [48.7841, -123.6155], r: 1000, dir: "down", who: "the Mount Tzouhalem Forest Reserve map (2023)", where: "northcowichan.ca", note: "a downhill trail (Mount Tzouhalem, North Cowichan)" },
    { name: "Showtime", c: [48.7819, -123.6222], r: 1000, dir: "down", who: "the Mount Tzouhalem Forest Reserve map (2023)", where: "northcowichan.ca", note: "listed for downhill riding (Mount Tzouhalem, North Cowichan)" },
    { name: "Showtime 2", c: [48.7819, -123.6222], r: 1000, dir: "down", who: "the Mount Tzouhalem Forest Reserve map (2023)", where: "northcowichan.ca", note: "listed for downhill riding (Mount Tzouhalem, North Cowichan)" },
    { name: "$1.87 DH", c: [48.8261, -123.755], r: 1000, dir: "down", who: "the Mount Prevost Forest Reserve map (2024)", where: "northcowichan.ca", note: "a descent; Mount Prevost's trails are for downhill riding" },
    { name: "Mr. T (lower)", c: [48.8332, -123.7429], r: 1000, dir: "down", who: "the Mount Prevost Forest Reserve map (2024)", where: "northcowichan.ca", note: "a descent; Mount Prevost's trails are for downhill riding" },
    { name: "Patchworx", c: [48.8326, -123.744], r: 1000, dir: "down", who: "the Mount Prevost Forest Reserve map (2024)", where: "northcowichan.ca", note: "a descent; Mount Prevost's trails are for downhill riding" },
    { name: "Toms Trail", c: [48.496, -123.4961], r: 1100, dir: "both", who: "the South Island Mountain Bike Society (2022)", where: "simbs.com", note: "two-way since 2022, when climbing lines were added (Thetis Lake)" },
    { name: "Little Face", c: [48.5285, -123.463], r: 1100, dir: "both", who: "the South Island Mountain Bike Society (September 2026)", where: "simbs.com", note: "a two-way blue trail (Hartland, Victoria)" },
    ...["True Grit", "Blazing Saddles", "Outlaw", "Rattlesnake", "Three Amigos", "Tumbleweed", "Quick Draw", "Tombstone", "Pale Rider", "Wrangler",
      "Fist Full of Dollars"].map((name) => ({ name, c: [50.667, -120.262], r: 800, dir: "down", who: "the City of Kamloops' Bike Ranch trail map",
      where: "kamloops.ca", note: "a Kamloops Bike Ranch descent" })),
    ...["Greenline", "Panda Gardens", "HWY 19", "Call It In", "Blue Hammer", "Step Brother", "Hustler", "Osezno", "Helter Skelter", "Little Blue",
      "Salami Hands", "The Wiz Upper", "The Wiz Lower", "Time Warp", "Lower Time Warp", "Riptide Ridge", "Straight Shot", "Back in Black",
      "Upper Helter Skelter", "Upper Monster Mile", "Monster Mile"].map((name) => ({ name, c: [49.749, -125.305], r: 2500, dir: "down",
      who: "Mount Washington's bike park trail guide (every descent in the park)", where: "mountwashington.ca", note: "a Mount Washington bike park descent" })),
    { name: "XC Climb", c: [50.667, -120.262], r: 800, dir: "both", who: "the City of Kamloops' Bike Ranch trail map", where: "kamloops.ca",
      note: "the Bike Ranch's XC Trail, the main way up and the easiest way down, ridden both ways" },
    { name: "Leftovers Skid Road", c: [50.103, -123.016], r: 1500, dir: "climb", who: "alex, who rides it", note: "an access skid road ridden as a climbing trail (Whistler)" },
    { name: "Chipmunk Rebellion", c: [50.1017, -123.0212], r: 1500, dir: "down", who: "WORCA", where: "worca.com, September 2019", note: "a downhill-only blue trail from Lord of the Squirrels toward the valley (Whistler)" },
    { name: "Rock Rabbit", c: [50.0962, -123.0079], r: 1500, dir: "down", who: "WORCA", where: "worca.com, October 2025", note: "the all-downhill bypass of Danimal South (Whistler)" },
    { name: "Yummy Numby", c: [50.127, -122.926], r: 3000, dir: "climb", who: "Vital MTB's Whistler guide", where: "vitalmtb.com", note: "a singletrack climb (Whistler)" },
    { name: "Highline", c: [50.07, -123.028], r: 3000, dir: "climb", who: "MTB Project", where: "mtbproject.com", note: "the warm-up climb to the Cheakamus descents (Whistler)" },
    { name: "Stl'lhalem Sintl'", c: [49.745, -123.075], r: 4000, dir: "climb", who: "SORCA's trail report (Oct/Nov 2025) and the District of Squamish trail data", where: "sorca.ca", note: "SORCA calls it the Climb Trail; it was Legacy Climb (Squamish)" },
    { name: "50 Shades of Green", c: [49.776, -123.118], r: 3000, dir: "climb", who: "Tourism Squamish's Alice Lake and Highlands map", where: "exploresquamish.com", note: "a well built climb into the Alice Lake and Mashiter trails (Squamish)" },
    { name: "Of Mice and Men", c: [49.77, -123.111], r: 3000, dir: "climb", who: "Singletracks", where: "singletracks.com", note: "an intermediate climbing trail in the Alice Lake network (Squamish)" },
    // Tourism Squamish's own trail pages and bike guides (checked 2026-11-27) say these are ridden both ways.
    // (Jack's was in this list until alex asked for it as a climb, 2026-12-22: its note above still says it is also ridden down.)
    ...[["Through the Looking Glass", [49.763, -123.135], "a connector between Brackendale and Alice Lake, built to be ridden either way"],
      ["Live Wire", [49.783, -123.147], "a gentle trail under the power lines, ridden both ways"],
      ["Sweet Judy", [49.768, -123.139], "a short trail beside the highway, ridden either way"],
      ["Section 57", [49.795, -123.125], "a trail ridden in more than one direction, also used to reach Cheshire Cat"],
      ["Wonderland", [49.787, -123.132], "a beginner cross-country trail ridden either way"],
      ["Tracks from Hell", [49.773, -123.106], "a fairly flat trail between Edith Lake and Mashiter Trail, ridden both ways"]]
      .map(([name, c, note]) => ({ name, c, r: 2000, dir: "both", who: "Tourism Squamish", where: "exploresquamish.com", note: `${note} (Squamish)` })),
    { name: "Cardiac Bypass", c: [49.328, -122.986], r: 3000, dir: "climb", who: "the NSMBA", where: "nsmba.ca", note: "part of the singletrack climb up Mount Seymour" },
    { name: "Academy Climb", c: [49.329, -122.987], r: 3000, dir: "climb", who: "the NSMBA", where: "nsmba.ca", note: "part of the singletrack climb up Mount Seymour" },
    { name: "Rapid Transit", c: [49.329, -122.986], r: 3000, dir: "climb", who: "the NSMBA", where: "nsmba.ca", note: "part of the singletrack climb up Mount Seymour" },
    { name: "C-Buster", c: [49.333, -122.986], r: 3000, dir: "climb", who: "the NSMBA", where: "nsmba.ca", note: "part of the singletrack climb up Mount Seymour" },
    { name: "Penny Lane", c: [49.333, -122.984], r: 3000, dir: "climb", who: "the NSMBA", where: "nsmba.ca", note: "part of the singletrack climb up Mount Seymour" },
    { name: "R&R Climb", c: [49.332, -122.987], r: 3000, dir: "climb", who: "the NSMBA", where: "nsmba.ca", note: "part of the singletrack climb up Mount Seymour" },
    { name: "NIMBY", c: [50.341, -122.782], r: 3000, dir: "climb", who: "Singletracks and Tourism Pemberton", where: "singletracks.com", note: "the first leg of the Mackenzie climb (Pemberton)" },
    { name: "Middle Earth", c: [50.355, -122.792], r: 3000, dir: "climb", who: "Singletracks", where: "singletracks.com", note: "the last leg of the Mackenzie climb (Pemberton)" },
    { name: "Ket-R-Done", c: [50.729, -120.161], r: 3000, dir: "climb", who: "Tourism Kamloops", where: "tourismkamloops.com", note: "Harper Mountain's dedicated uphill route (Kamloops)" },
    // Harper Mountain descents (Tourism Kamloops 2021 and 2024; KMBTA says several Harper trails are downhill only), checked 2026-11-27.
    ...[["Easy Rider", [50.722, -120.156], "Harper Mountain's classic fast and flowy descent"], ["Pimperknot", [50.721, -120.151], "a Harper Mountain descent with big jumps"],
      ["Tempus Fugit", [50.729, -120.165], "the long top-to-bottom descent after T.E.A. Time"]]
      .map(([name, c, note]) => ({ name, c, r: 2500, dir: "down", who: "Tourism Kamloops", where: "tourismkamloops.com", note: `${note} (Kamloops)` })),
    // Sun Peaks' Mt. Morrisey pedal-access trails (Sun Peaks Resort, checked 2026-11-27): one climb, three descents.
    { name: "Cedar Twist", c: [50.881, -119.872], r: 3000, dir: "climb", who: "Sun Peaks Resort", where: "sunpeaksresort.com", note: "the 6 km singletrack climb to the top of Mt. Morrisey (Sun Peaks)" },
    ...["Calypso Groove", "El Diablo", "Stumpwheed"].map((name) => ({ name, c: [50.867, -119.885], r: 3000, dir: "down", who: "Sun Peaks Resort",
      where: "sunpeaksresort.com", note: "a descent from the top of Mt. Morrisey (Sun Peaks)" })),
    { name: "Holy Pail Up", c: [49.863, -119.657], r: 3000, dir: "climb", who: "Visit Westside's riders' guide", where: "visitwestside.com", note: "the cross-country climb at Smith Creek (West Kelowna)" },
    { name: "Stone Free", c: [50.19, -119.245], r: 3000, dir: "climb", who: "Tourism Vernon", where: "tourismvernon.com", note: "the climb before the Flovid flow trail (Vernon)" },
    { name: "Yellow Brick Road", c: [49.572, -119.559], r: 3000, dir: "climb", who: "Visit Penticton", where: "visitpenticton.com", note: "the main climb at Three Blind Mice (Penticton)" },
    { name: "Buff Enuff", c: [50.966, -118.236], r: 3000, dir: "climb", who: "Singletracks", where: "singletracks.com", note: "a climb in the Mount Macpherson trails (Revelstoke)" },
    { name: "Schacher", c: [51.275, -116.895], r: 3000, dir: "climb", who: "Pinkbike", where: "pinkbike.com", note: "the climbing trail from Golden to the Mount 7 launch" },
    { name: "Swine Flu", c: [49.535, -115.069], r: 3000, dir: "climb", who: "the Fernie trail map", where: "wiki.ubc.ca", note: "a technical ascent up Mount Proctor (Fernie)" },
    { name: "Dairy Run", c: [49.526, -115.054], r: 3000, dir: "climb", who: "the Fernie trail map", where: "wiki.ubc.ca", note: "the climb to the base of Swine Flu (Fernie)" },
    { name: "Bottoms Up", c: [49.485, -117.359], r: 3000, dir: "climb", who: "Singletracks", where: "singletracks.com", note: "the easy way to climb Morning Mountain (Nelson)" },
    // Canmore: Alberta Parks says the preferred use of these two is downhill mountain biking (checked 2026-11-28).
    { name: "Reclaimer Trail", c: [51.0812, -115.4013], r: 1500, dir: "down", who: "Alberta Parks' Canmore and Area trail report", where: "albertaparks.ca", note: "a trail whose preferred use is downhill riding, ending at the Grassi Lakes parking lot (Canmore)" },
    { name: "Riders of Rohan", c: [51.0724, -115.3978], r: 1500, dir: "down", who: "Alberta Parks' Canmore and Area trail report", where: "albertaparks.ca", note: "a trail whose preferred use is downhill riding, from Whiteman's Pond to the Quarry Lake parking lot (Canmore)" },
    // Okanagan local sources (checked 2026-11-27): the Greater Vernon trail map, Tourism Kelowna, Kelowna.com, Visit Westside,
    // Visit Penticton's Swagman ride guides and Summerland.com say which way these are ridden.
    { name: "Pali Gap", c: [50.174, -119.243], r: 1300, dir: "climb", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "mostly ridden as a climb to the King Eddy Plateau trails (Vernon)" },
    { name: "Silver Shack", c: [50.376, -119.035], r: 1000, dir: "climb", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a dedicated singletrack climb to the top of SilverStar (Vernon)" },
    { name: "Coffee Grinder", c: [50.356, -119.099], r: 1000, dir: "climb", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a short climbing trail from the lower Sovereign Lake parking area (Vernon)" },
    { name: "The Wall", c: [50.21, -119.244], r: 1000, dir: "climb", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "Kalamalka Lake Provincial Park's classic climb to The Lookout (Vernon)" },
    { name: "Crosstown Traffic", c: [50.196, -119.244], r: 1000, dir: "climb", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "usually ridden as a climb (Kalamalka Lake Provincial Park)" },
    { name: "The Nest", c: [50.177, -119.415], r: 1000, dir: "climb", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "the start of the main climb at Predator Ridge (Vernon)" },
    { name: "RPM", c: [50.173, -119.431], r: 1000, dir: "down", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "mostly ridden down from Upper Veedol (Ellison Provincial Park)" },
    { name: "No Boats", c: [50.195, -119.244], r: 1000, dir: "down", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "almost always ridden down (Kalamalka Lake Provincial Park)" },
    { name: "Twisted Sisters", c: [50.186, -119.256], r: 1000, dir: "down", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a descent (Kalamalka Lake Provincial Park)" },
    { name: "Big Ed", c: [50.186, -119.215], r: 1000, dir: "down", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a long descent from the King Eddy Plateau (Vernon)" },
    { name: "Thread", c: [50.356, -119.095], r: 1000, dir: "down", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a descent to the Sovereign Lake sign (Vernon)" },
    { name: "Deez Nutz", c: [50.175, -119.43], r: 1000, dir: "down", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a short, steep descent (Ellison Provincial Park)" },
    { name: "Typical Situation", c: [50.175, -119.424], r: 1000, dir: "both", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "ridden both as a climb and as a descent (Ellison Provincial Park)" },
    { name: "Pond Loop", c: [50.193, -119.243], r: 1000, dir: "both", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a connector ridden either way (Kalamalka Lake Provincial Park)" },
    { name: "Cougar Trap", c: [50.19, -119.262], r: 1000, dir: "both", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a connector to the Cougar Canyon parking lot, ridden either way (Vernon)" },
    { name: "The Rift", c: [50.188, -119.413], r: 1000, dir: "both", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "ridden both ways at Predator Ridge (Vernon)" },
    { name: "Cosens Bay Express", c: [50.194, -119.255], r: 1000, dir: "both", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a descent to Cosens Bay also used as a climb (Kalamalka Lake Provincial Park)" },
    { name: "Cosen's Bay Express", c: [50.195, -119.255], r: 1000, dir: "both", who: "the Greater Vernon trail map", where: "tourismvernon.com", note: "a descent to Cosens Bay also used as a climb (Kalamalka Lake Provincial Park)" },
    { name: "Lost Lake Trail", c: [49.783, -119.404], r: 1700, dir: "climb", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "the main climb into the Crawford trails (Kelowna)" },
    { name: "Pink Highway", c: [49.796, -119.426], r: 1300, dir: "climb", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a climb from Teddy Bear Junction toward Boris (Kelowna)" },
    { name: "Galloping", c: [49.811, -119.418], r: 1000, dir: "both", who: "Kelowna.com", where: "kelowna.com", note: "a two-way trail, climbed or descended (Crawford, Kelowna)" },
    { name: "Vapour", c: [49.799, -119.417], r: 1100, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a descent from the Kettle Valley Railway (Crawford, Kelowna)" },
    { name: "Heckle", c: [49.81, -119.435], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a fast descent (Crawford, Kelowna)" },
    { name: "Rocky Screech", c: [49.809, -119.437], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a descent after a short climb from Connector (Crawford, Kelowna)" },
    { name: "Simpson Trail", c: [49.909, -119.479], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a flow descent (Knox Mountain, Kelowna)" },
    { name: "Shale Trail", c: [49.908, -119.484], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a machine-built descent (Knox Mountain, Kelowna)" },
    { name: "Feel the Love", c: [49.864, -119.658], r: 1000, dir: "down", who: "Visit Westside's riders' guide", where: "visitwestside.com", note: "a descent after the Holy Pail climb (Smith Creek, West Kelowna)" },
    { name: "FOMO", c: [49.86, -119.661], r: 1000, dir: "down", who: "Visit Westside's riders' guide", where: "visitwestside.com", note: "a descent off Feel the Love (Smith Creek, West Kelowna)" },
    { name: "Dear Santa", c: [49.865, -119.663], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a descent (Smith Creek, West Kelowna)" },
    { name: "Kid Dyn-O-Myt", c: [49.872, -119.656], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a descent into Feel the Love (Smith Creek, West Kelowna)" },
    { name: "Kerplop", c: [49.768, -119.463], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a Gillard descent from the Kettle Valley Railway (Kelowna)" },
    { name: "Moose Knuckle", c: [49.768, -119.461], r: 1100, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a Gillard descent (Kelowna)" },
    { name: "Lower Kerplop", c: [49.777, -119.457], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a Gillard descent (Kelowna)" },
    { name: "St Ripper", c: [49.779, -119.456], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a Gillard descent (Kelowna)" },
    { name: "Wobbly Pops", c: [49.784, -119.459], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a Gillard descent (Kelowna)" },
    { name: "Boss Hog", c: [49.784, -119.461], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a Gillard descent to the parking lot (Kelowna)" },
    { name: "Rubber Down", c: [49.779, -119.456], r: 1000, dir: "down", who: "Tourism Kelowna", where: "tourismkelowna.com", note: "a Gillard descent (Kelowna)" },
    { name: "Neverland - Lower", c: [49.585, -119.538], r: 1000, dir: "climb", who: "Visit Penticton", where: "visitpenticton.com", note: "a climb after Yellow Brick Road (Three Blind Mice, Penticton)" },
    { name: "Neverland - Upper", c: [49.583, -119.527], r: 1000, dir: "climb", who: "Visit Penticton", where: "visitpenticton.com", note: "a climb to the top of Three Blind Mice (Penticton)" },
    { name: "Red Gate to Classic", c: [49.519, -119.543], r: 1000, dir: "climb", who: "Visit Penticton", where: "visitpenticton.com", note: "a climb from the Campbell Mountain trailhead (Penticton)" },
    { name: "Sufferin to DQ", c: [49.514, -119.546], r: 1000, dir: "climb", who: "Visit Penticton", where: "visitpenticton.com", note: "a climb to a lookout (Campbell Mountain, Penticton)" },
    { name: "Summer Games", c: [49.508, -119.553], r: 1000, dir: "climb", who: "Visit Penticton", where: "visitpenticton.com", note: "a steep climb (Campbell Mountain, Penticton)" },
    { name: "Whoop Trail", c: [49.505, -119.543], r: 1000, dir: "down", who: "Visit Penticton", where: "visitpenticton.com", note: "a flowing descent (Campbell Mountain, Penticton)" },
    { name: "Lower Whoops", c: [49.501, -119.555], r: 1000, dir: "down", who: "Visit Penticton", where: "visitpenticton.com", note: "a flowing descent (Campbell Mountain, Penticton)" },
    { name: "Eagle", c: [49.575, -119.544], r: 1000, dir: "down", who: "Visit Penticton", where: "visitpenticton.com", note: "a black descent (Three Blind Mice, Penticton)" },
    { name: "Jose", c: [49.574, -119.537], r: 1000, dir: "down", who: "Visit Penticton", where: "visitpenticton.com", note: "a black descent (Three Blind Mice, Penticton)" },
    { name: "Drops a Lot", c: [49.57, -119.552], r: 1000, dir: "down", who: "Visit Penticton", where: "visitpenticton.com", note: "a descent with many drops (Three Blind Mice, Penticton)" },
    { name: "Flow Coaster", c: [49.545, -119.553], r: 1000, dir: "down", who: "Visit Penticton", where: "visitpenticton.com", note: "a flow descent (Three Blind Mice, Penticton)" },
    { name: "Wedding Crashers", c: [49.554, -119.555], r: 1000, dir: "down", who: "Visit Penticton", where: "visitpenticton.com", note: "a freeride descent (Three Blind Mice, Penticton)" },
    { name: "Roxy Roller", c: [49.608, -119.708], r: 1000, dir: "down", who: "Summerland.com", where: "summerland.com", note: "downhill only (Cartwright Mountain, Summerland)" },
    { name: "Rollercoaster", c: [49.612, -119.711], r: 1000, dir: "down", who: "Summerland.com", where: "summerland.com", note: "a descent toward Roxy Roller (Cartwright Mountain, Summerland)" },
    { name: "Dragon's Back", c: [49.6, -119.699], r: 1000, dir: "down", who: "Summerland.com", where: "summerland.com", note: "mostly ridden downhill (Cartwright Mountain, Summerland)" },
    // Atlantic Canada: club and town maps (2024-2026) that give a direction OpenStreetMap doesn't tag.
    { name: "Bull", c: [46.03966, -66.53498], r: 500, dir: "down", who: "River Valley Cycling", where: "rivervalleycycling.com", note: "downhill only (Penniac, Fredericton)" },
    { name: "Dozer", c: [46.03966, -66.53498], r: 500, dir: "down", who: "River Valley Cycling", where: "rivervalleycycling.com", note: "downhill only (Penniac, Fredericton)" },
    { name: "Obsession", c: [45.87451, -66.90757], r: 500, dir: "down", who: "River Valley Cycling", where: "rivervalleycycling.com", note: "a downhill-only flow trail (Woolastook, near Fredericton)" },
    { name: "The Motorway", c: [45.46247, -65.92955], r: 500, dir: "down", who: "the Millennium Cycle Bike Park map (Quispamsis)", where: "quispamsis.ca", note: "downhill only (Millennium Cycle Bike Park, Quispamsis)" },
    { name: "Snake Bite", c: [45.46206, -65.93009], r: 500, dir: "down", who: "the Millennium Cycle Bike Park map (Quispamsis)", where: "quispamsis.ca", note: "downhill only (Millennium Cycle Bike Park, Quispamsis)" },
    { name: "The Convex", c: [45.46211, -65.92972], r: 500, dir: "down", who: "the Millennium Cycle Bike Park map (Quispamsis)", where: "quispamsis.ca", note: "downhill only (Millennium Cycle Bike Park, Quispamsis)" },
    { name: "Summit Trail", c: [45.87448, -66.90451], r: 500, dir: "climb", who: "River Valley Cycling's Woolastook trailhead map (2025)", where: "rivervalleycycling.com", note: "a climbing trail (Woolastook, near Fredericton)" },
    { name: "Enthusiast's Path", c: [45.30721, -66.04369], r: 500, dir: "climb", who: "Saint John Cycling", where: "saintjohncycling.com", note: "a climbing trail (Rockwood Park, Saint John)" },
    // Cypress Hills Provincial Park (Elkwater, Alberta): Alberta Parks' trail pages.
    { name: "Last Grizzly", c: [49.65561, -110.27753], r: 500, dir: "down", who: "Alberta Parks", where: "albertaparks.ca", note: "downhill only, bikes only (Cypress Hills Provincial Park)" },
    { name: "Sorry", c: [49.65631, -110.26781], r: 900, dir: "climb", who: "Alberta Parks", where: "albertaparks.ca", note: "a climbing trail for bikes up to Hidden Valley (Cypress Hills Provincial Park)" },
    // Kootenays, Hinton, Shuswap and Quebec (2026-12-23): directions the park's, club's or town's own map or page gives.
    { name: "Apex", c: [46.9828, -71.4131], r: 1000, dir: "climb", who: "Empire 47's summer trail map (2026)", where: "empire47.com", note: "a climbing trail (Empire 47)" },
    { name: "Godendard", c: [46.9809, -71.4247], r: 1000, dir: "climb", who: "Empire 47's summer trail map (2026)", where: "empire47.com", note: "a climbing trail (Empire 47)" },
    { name: "Kerozen", c: [46.9787, -71.402], r: 1200, dir: "climb", who: "Empire 47's summer trail map (2026)", where: "empire47.com", note: "a climbing trail (Empire 47)" },
    { name: "Reconstituée Nord", c: [46.9834, -71.4136], r: 1000, dir: "climb", who: "Empire 47's summer trail map (2026)", where: "empire47.com", note: "a climbing trail (Empire 47)" },
    { name: "Reconstituée Sud", c: [46.9748, -71.4114], r: 1000, dir: "climb", who: "Empire 47's summer trail map (2026)", where: "empire47.com", note: "a climbing trail (Empire 47)" },
    { name: "Montée de la Soif", c: [46.9786, -71.4203], r: 1200, dir: "climb", who: "Empire 47's summer trail map (2026)", where: "empire47.com", note: "a climbing trail (Empire 47)" },
    { name: "La Pente Côte", c: [46.9053, -71.8074], r: 1000, dir: "climb", who: "Vallée Bras-du-Nord's Saint-Raymond map (2024)", where: "valleebrasdunord.com", note: "a climbing trail (Saint-Raymond)" },
    { name: "Montée de Berne", c: [46.9278, -71.8042], r: 1000, dir: "climb", who: "Vallée Bras-du-Nord's Saint-Raymond map (2024)", where: "valleebrasdunord.com", note: "a climbing trail (Saint-Raymond)" },
    { name: "La Remonte Pente", c: [46.9081, -71.8079], r: 1000, dir: "climb", who: "Vallée Bras-du-Nord's Saint-Raymond map (2024)", where: "valleebrasdunord.com", note: "a climbing trail (Saint-Raymond)" },
    { name: "La Montée du Belvedere", c: [46.9245, -71.8044], r: 1000, dir: "climb", who: "Vallée Bras-du-Nord's Saint-Raymond map (2024)", where: "valleebrasdunord.com", note: "a climbing trail (Saint-Raymond)" },
    { name: "Bus Jaune", c: [47.2911, -70.6131], r: 1700, dir: "climb", who: "Le Massif de Charlevoix's trail map (2024)", where: "lemassif.com", note: "a climbing trail (Le Massif)" },
    { name: "Tortillard", c: [47.2945, -70.598], r: 1000, dir: "climb", who: "Le Massif de Charlevoix's trail map (2024)", where: "lemassif.com", note: "a climbing trail (Le Massif)" },
    { name: "Léandre", c: [45.3819, -71.9137], r: 1000, dir: "climb", who: "the Parc du Mont-Bellevue trail map (2025)", where: "parcmontbellevue.com", note: "one way up (Mont-Bellevue, Sherbrooke)" },
    { name: "Kamikaze", c: [45.3835, -71.9152], r: 1000, dir: "down", who: "the Parc du Mont-Bellevue trail map (2025)", where: "parcmontbellevue.com", note: "one way down (Mont-Bellevue, Sherbrooke)" },
    { name: "L'Épingle", c: [45.3841, -71.9137], r: 1000, dir: "down", who: "the Parc du Mont-Bellevue trail map (2025)", where: "parcmontbellevue.com", note: "one way down (Mont-Bellevue, Sherbrooke)" },
    { name: "Phénomène Bacon", c: [45.383, -71.9143], r: 1000, dir: "down", who: "the Parc du Mont-Bellevue trail map (2025)", where: "parcmontbellevue.com", note: "one way down (Mont-Bellevue, Sherbrooke)" },
    { name: "Ligne de sauts", c: [45.3829, -71.9103], r: 1000, dir: "down", who: "the Parc du Mont-Bellevue trail map (2025)", where: "parcmontbellevue.com", note: "one way down (Mont-Bellevue, Sherbrooke)" },
    { name: "La côte à Ti-Père", c: [46.6281, -70.4643], r: 1000, dir: "climb", who: "Parc régional du Massif du Sud", where: "massifdusud.com", note: "a climb from the park entrance (Massif du Sud)" },
    { name: "Le French Connection", c: [46.6163, -70.4625], r: 1000, dir: "climb", who: "Parc régional du Massif du Sud", where: "massifdusud.com", note: "a short climb (Massif du Sud)" },
    { name: "Les Grandes Manoeuvres", c: [46.6145, -70.4484], r: 1000, dir: "down", who: "Parc régional du Massif du Sud", where: "massifdusud.com", note: "a descent (Massif du Sud)" },
    { name: "La Rebelle", c: [46.6154, -70.4463], r: 1000, dir: "down", who: "Parc régional du Massif du Sud", where: "massifdusud.com", note: "a descent (Massif du Sud)" },
    { name: "La Transit Express", c: [46.6194, -70.4531], r: 1000, dir: "down", who: "Parc régional du Massif du Sud", where: "massifdusud.com", note: "a descent (Massif du Sud)" },
    { name: "L'Embardée", c: [46.6282, -70.4669], r: 1000, dir: "down", who: "Parc régional du Massif du Sud", where: "massifdusud.com", note: "a descent (Massif du Sud)" },
    { name: "Stairway to Heaven", c: [53.3371, -117.553], r: 1000, dir: "climb", who: "the Hinton Mountain Bike Association", where: "bikehinton.com", note: "the climbing trail onto Bighorn Ridge (Hinton)" },
    { name: "Ptite-Crisse", c: [46.1998, -74.5928], r: 1000, dir: "climb", who: "Club de vélo de montagne Mont-Tremblant", where: "velomonttremblant.com", note: "a climb for advanced riders (Mont-Tremblant)" },
    { name: "No Brakes", c: [49.9255, -116.9139], r: 1500, dir: "down", who: "the Kaslo area trail maps (2026)", where: "korts.ca", note: "primarily ridden downhill (Kaslo)" },
    { name: "Destiny Ridge", c: [49.8962, -116.9448], r: 1200, dir: "down", who: "the Kaslo area trail maps (2026)", where: "korts.ca", note: "primarily ridden downhill (Kaslo)" },
    { name: "High Commander", c: [49.9202, -116.9738], r: 1100, dir: "down", who: "the Kaslo area trail maps (2026)", where: "korts.ca", note: "primarily ridden downhill (Kaslo)" },
    { name: "Roller Coaster Trail", c: [49.5219, -115.7295], r: 1100, dir: "down", who: "the Cranbrook Community Forest Society", where: "cranbrookcommunityforest.com", note: "mostly ridden downhill (Cranbrook Community Forest)" },
    { name: "Spooner", c: [49.0653, -118.2477], r: 1000, dir: "down", who: "Christina Lake's visitor site", where: "christinalake.ca", note: "a descent from Stewart Creek Road (Christina Lake)" },
    { name: "Westlake Trail", c: [49.0454, -118.2465], r: 1000, dir: "down", who: "Christina Lake's visitor site", where: "christinalake.ca", note: "a descent from Stewart Creek Road (Christina Lake)" },
    { name: "Hemlock Glide", c: [50.7486, -119.1598], r: 1000, dir: "down", who: "the Rubberhead trail map (2025)", where: "csrd.bc.ca", note: "downhill only (Rubberhead, Salmon Arm)" },
    { name: "L'Intersection", c: [45.152, -71.7915], r: 1000, dir: "oneway", who: "the Parc de la Gorge de Coaticook trail map (2025)", where: "gorgedecoaticook.qc.ca", note: "one way on the map (Gorge de Coaticook)" },
    { name: "Les archers", c: [45.1532, -71.7944], r: 1000, dir: "oneway", who: "the Parc de la Gorge de Coaticook trail map (2025)", where: "gorgedecoaticook.qc.ca", note: "one way on the map (Gorge de Coaticook)" },
    { name: "La Technique", c: [45.1508, -71.7914], r: 1000, dir: "oneway", who: "the Parc de la Gorge de Coaticook trail map (2025)", where: "gorgedecoaticook.qc.ca", note: "one way on the map (Gorge de Coaticook)" },
    { name: "Le Ruisseau", c: [45.1501, -71.7885], r: 1000, dir: "oneway", who: "the Parc de la Gorge de Coaticook trail map (2025)", where: "gorgedecoaticook.qc.ca", note: "one way on the map (Gorge de Coaticook)" },
    { name: "La ruisseau", c: [45.1523, -71.7883], r: 1000, dir: "oneway", who: "the Parc de la Gorge de Coaticook trail map (2025)", where: "gorgedecoaticook.qc.ca", note: "one way on the map (Gorge de Coaticook)" },
    { name: "24 - Chasse-Gallerie", c: [45.0921, -71.5816], r: 1000, dir: "oneway", who: "the Forêt Hereford trail map (2025)", where: "circuitsfrontieres.com", note: "one way on the map (Forêt Hereford)" },
    { name: "26 - 50 Pesos", c: [45.0929, -71.5738], r: 1000, dir: "oneway", who: "the Forêt Hereford trail map (2025)", where: "circuitsfrontieres.com", note: "one way on the map (Forêt Hereford)" },
    { name: "27 - Aiguille", c: [45.0677, -71.5446], r: 1000, dir: "oneway", who: "the Forêt Hereford trail map (2025)", where: "circuitsfrontieres.com", note: "one way on the map (Forêt Hereford)" },
  ];
  const WHY = {
    none: "No map tag, local trail data or rider report says which way it's ridden, so it's shown as both ways.",
  };
  const fold = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const metres = (a, b) => Math.hypot((b[0] - a[0]) * 110540, (b[1] - a[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180));
  const nameOf = (t) => t.name || t["mtb:name"] || t["tf:name"] || "";
  const handOf = (t, geom) => {
    const n = fold(nameOf(t)), mid = geom && geom.length ? geom[geom.length >> 1] : null;
    return n && mid ? HAND.find((h) => fold(h.name) === n && metres(mid, h.c) <= h.r) : null;
  };
  // One-way for bikes: 1 along the line, -1 against it, 0 both ways, null not tagged. oneway:bicycle wins over oneway.
  function onewayTag(t) {
    const v = t["oneway:bicycle"] != null ? t["oneway:bicycle"] : t["oneway:mtb"] != null ? t["oneway:mtb"] : t.oneway;
    return v === "yes" || v === "1" || v === "true" ? 1 : v === "-1" || v === "reverse" ? -1 : v === "no" ? 0 : null;
  }
  // incline=up/down or a signed percentage: which way the line climbs (1 up along it, -1 down along it), else 0.
  function inclineOf(t) {
    const v = (t.incline || "").trim();
    if (v === "up") return 1;
    if (v === "down") return -1;
    const p = parseFloat(v);
    return isNaN(p) || Math.abs(p) < 3 ? 0 : p > 0 ? 1 : -1;
  }
  // Names that say it: "Ski Hill Climb", "Uptrack", "Paydirt (climb)", "Cypress East Climb Trail"; "Canadian Open DH",
  // "Soul Train Descent", "Down-Track". Not "Sunny Side Up", "Get Down", "Climb Connector ... Descend" (both words: no).
  // "Going Up Trail" (Cranbrook; alex 2026-12-22, "add all").
  const UP_NAME = /\b(climb|climbing|ascent|uptrack|up ?track|up-track|uphill|going up)\b/i, DOWN_NAME = /\b(dh|downhill|descent|down ?track|down-track)\b/i;

  // The direction from the trail's own tags and name (and the HAND list), without the nightly data. null: nothing says.
  function rules(t, geom) {
    if (!t) return null;
    const h = handOf(t, geom);
    if (h) return { dir: h.dir, along: h.wrongWay ? 0 : onewayTag(t) || 0, src: "hand", why: `${h.note[0].toUpperCase()}${h.note.slice(1)}, says ${h.who}${h.where ? ` (${h.where})` : ""}.` };
    const one = onewayTag(t), inc = inclineOf(t), type = `${t["mtb:type"] || ""} ${t.mtb || ""}`.toLowerCase(), name = nameOf(t);
    if (/uphill|climb/.test(type)) return { dir: "climb", along: 0, src: "osm", why: "Tagged as a climbing trail on OpenStreetMap (mtb:type)." };
    if (one && inc) return { dir: one === inc ? "climb" : "down", along: one, src: "osm", why: `Tagged one-way and ${one === inc ? "uphill" : "downhill"} on OpenStreetMap.` };
    if (/downhill|\bdh\b|gravity|freeride/.test(type) || t.downhill === "yes") return { dir: "down", along: one || 0, src: "osm", why: "Tagged as a downhill trail on OpenStreetMap (mtb:type)." };
    const up = UP_NAME.test(name), dn = DOWN_NAME.test(name);
    if (one && up !== dn) return { dir: up ? "climb" : "down", along: one, src: "osm", why: `Tagged one-way for bikes on OpenStreetMap, and its name says it's a ${up ? "climb" : "descent"}.` };
    if (one) return { dir: "oneway", along: one, src: "osm", why: "Tagged one-way for bikes on OpenStreetMap." };
    if (up && !dn) return { dir: "climb", along: 0, src: "name", why: "Its name says it's a climb." };
    if (dn && !up) return { dir: "down", along: 0, src: "name", why: "Its name says it's a descent." };
    if (+t["mtb:scale:uphill"] >= 5) return { dir: "down", along: 0, src: "osm", weak: true, why: "OpenStreetMap rates it too steep or rough to ride up (mtb:scale:uphill 5), so it's likely ridden down." };
    if (one === 0) return { dir: "both", along: 0, src: "osm", why: "Tagged two-way on OpenStreetMap." };
    return null;
  }

  // ---------- data/directions.json (the nightly build) ----------
  const SRC_WHY = {
    same: (n) => `Another piece of the same trail${n ? ` (${n})` : ""}, joined to this one, is marked that way.`,
    osm: (n) => `Tagged one-way for bikes on OpenStreetMap${n ? `, and it goes ${n}` : ""}.`,
    wh: (n) => `The Resort Municipality of Whistler's trail data says ${n ? `“${n}”` : "so"}.`,
    csrd: (n) => `The Columbia Shuswap Regional District's trail data says ${n ? `“${n}”` : "so"}.`,
  };
  let data = null;
  const listeners = [];
  if (root.fetch && root.document) {
    root.fetch("data/directions.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((j) => { if (j && j.v === 1) { data = j.ways; listeners.forEach((fn) => { try { fn(); } catch (e) { console.warn(e); } }); } });
  }
  function of(tags, geom, id) {
    const r = rules(tags, geom), d = data && id > 0 ? data[id] : null;
    if (r && r.src === "hand") { if (d && d[2] === "hand" && d[0] === r.dir) r.along = d[1] || 0; return r; }   // a newer HAND list wins
    if (d) {   // [dir, along, src, note]
      const why = r && r.src === d[2] && r.dir === d[0] ? r.why : SRC_WHY[d[2]] ? SRC_WHY[d[2]](d[3]) : r ? r.why : "";
      return { dir: d[0], along: d[1] || 0, src: d[2], why };
    }
    return r || { dir: "both", along: 0, src: "none", why: WHY.none };
  }
  const api = { of, rules, HAND, onChange: (fn) => listeners.push(fn) };
  root.tfDir = api;
})(typeof window !== "undefined" ? window : globalThis);
