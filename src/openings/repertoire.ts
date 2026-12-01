// The opening repertoire: hand-written lessons that explain the plans and ideas behind every move.
// Lines are written as PGN movetext with comments in {braces}. Inside a comment, [%cal Gf3e5,Rd8h4]
// draws arrows (G green = our idea, R red = their threat, B blue, Y yellow), as on Lichess.
// The first line of an opening explains the shared moves; later lines only need comments from
// the point where they branch off. Every line is checked for legality by scripts/check-openings.ts.

export type Side = 'white' | 'black';

export interface LineDef {
  id: string;
  name: string;
  /** PGN movetext with {comments}. */
  pgn: string;
  /** What to aim for once the line ends: the middlegame plan. */
  plan: string;
}

export interface OpeningDef {
  id: string;
  name: string;
  side: Side;
  eco: string;
  tagline: string;
  /** Moves that lead into the opening; in Spar mode the bot is held to these. */
  entry: string;
  idea: string;
  structure: string;
  plans: string[];
  theirPlans: string[];
  pitfalls: string[];
  lines: LineDef[];
}

export const REPERTOIRE: OpeningDef[] = [
  // ------------------------------------------------------------------ London
  {
    id: 'london',
    name: 'London System',
    side: 'white',
    eco: 'D02 / A46 / A48',
    tagline: 'One solid setup against almost everything: d4, Bf4, e3, Nf3, c3, Bd3, Nbd2, castle.',
    entry: '1.d4',
    idea:
      'The London is a system, not a memorised line. White builds a pawn pyramid c3-d4-e3, develops the dark-squared bishop to f4 BEFORE playing e3 (so it is not locked in), and then chooses a plan based on what Black does. Because the setup barely changes, you can spend your thinking time on plans instead of theory.',
    structure:
      'Pawns on c3, d4 and e3 form a triangle that is very hard to break. The e5 square is the key: the bishop on f4 and the pawn on d4 both control it, so a knight on e5 is often a monster. Black usually gets a solid position with ...d5, ...e6, ...c5, so the fight is about who gets their break (Black\'s ...c5/...e5, White\'s e4 or f4) in first.',
    plans: [
      'Kingside attack: Bd3 aims at h7, Ne5 then f4 to clamp e5, then Qf3, Rf3-h3 or a g4-g5 pawn storm. Best when Black has castled short and closed the centre with ...e6.',
      'Central break: after Nbd2 and Qe2 (or Qc2), push e3-e4 to open lines for your pieces. Best when Black has been passive or has traded the d5 pawn.',
      'Keep the London bishop: if Black offers a trade with ...Bd6, retreat Bg3. If ...Bxg3, recapture hxg3 and your h1 rook gets the half-open h-file.',
      'Against a King\'s Indian setup (...g6, ...Bg7, ...d6), play h3 early so the bishop can retreat to h2 when Black plays ...Nh5 or ...e5.',
    ],
    theirPlans: [
      '...c5 and ...Qb6, hitting b2 (your bishop left c1, so b2 is loose). Answer with Qb3 or, when the knight is not on c6 yet, the counterattack Nc3.',
      '...Nh5 to hunt the f4 bishop. Have a retreat ready (Bg3, or Bh2 after h3) or play Bg5.',
      '...Bd6 to trade your best minor piece. Usually avoid it with Bg3.',
      'A quick ...c5 and ...cxd4 to open the c-file: recapture exd4 to keep a strong centre and open the e-file.',
    ],
    pitfalls: [
      'Never play Nc3 in the main setup (except as the tactical shot against an early ...Qb6): it blocks your c-pawn, and c3 is what holds the pyramid together.',
      'Do not play e3 before Bf4, or the bishop is shut in and the London turns into a passive Colle.',
      'Do not grab b7 with the queen without checking ...Nc6/...Nb4 or ...Qb6 tricks against your own queen and b2.',
    ],
    lines: [
      {
        id: 'london-main',
        name: 'Main setup vs ...d5, ...e6, ...Bd6',
        pgn: `1.d4 {Claim the centre. The d4 pawn controls e5 and c5, the two squares the London is built around.} d5
2.Bf4 {The modern move order: the bishop comes out before e3 so it ends up outside the pawn chain, eyeing c7 and e5. [%cal Gf4e5,Gf4c7]}
Nf6 3.e3 {Builds the pyramid and opens the diagonal for the f1 bishop.} e6
4.Nf3 {Controls e5 a second time and prepares to castle.} Bd6 {Black challenges your bishop. Trading it would leave e5 weak.}
5.Bg3 {Keep the bishop. If 5...Bxg3 6.hxg3, the doubled pawn is harmless and your h1 rook gets the half-open h-file for a kingside attack. [%cal Gg3d6]}
O-O 6.Bd3 {The bishop aims straight at h7, where Black has just castled. [%cal Gd3h7]}
c5 {Black's main counterplay: pressure on d4 and a possible ...c4 or ...cxd4.} 7.c3 {Completes the triangle c3-d4-e3. If Black takes on d4, recapture with the e- or c-pawn and your centre stays.}
Nc6 8.Nbd2 {The knight goes to d2, never c3: it supports e4 and can reach f3 or e5 later, and keeps the c-pawn free.}
b6 {Black prepares ...Bb7, a solid setup.} 9.Ne5 {Plant the knight on e5. It is supported by d4 and will be backed up by f4 next. [%cal Gf2f4,Gd3h7]}
Bb7 10.f4 {A Stonewall-style clamp on e5. Now the plan is to castle, then Qf3, Rf3-h3 or g4-g5 to attack the black king. [%cal Gd1f3,Gg2g4]}`,
        plan:
          'Castle short, then attack on the kingside with Qf3, Rf3-h3 and possibly g4-g5. Keep the knight on e5 as long as possible: if Black trades it with ...Nxe5, recapture with the f- or d-pawn so you still control the dark squares. Black\'s counterplay is ...cxd4 and pressure down the c-file, so keep c3 and d4 protected.',
      },
      {
        id: 'london-qb6',
        name: '...c5, ...Nc6, ...Qb6 (attacking b2)',
        pgn: `1.d4 d5 2.Bf4 c5 {The most testing reply. Black hits d4 straight away, before you have played c3.}
3.e3 {Keep calm and support d4. If 3...cxd4 4.exd4, you get the open e-file and a free light-squared bishop.}
Nc6 4.c3 {The pyramid again. Now d4 is solid.} Qb6 {The point of Black's play: with your bishop on f4, the b2 pawn has no defender. [%cal Rb6b2]}
5.Qb3 {The standard answer: offer a queen trade. If 5...Qxb3 6.axb3, your doubled pawns are a plus: the a1 rook gets the open a-file and the b3 pawn controls c4. [%cal Gb3b6]}
c4 {Black avoids the trade and gains space, but releases the pressure on d4. The centre is now closed.}
6.Qc2 {The queen steps back to a safe square, still keeping an eye on e4 and the h7-b1 diagonal.} Bf5 {Black attacks your queen on the same diagonal.}
7.Qc1 {Back to c1, guarding b2. The queen looks passive, but Black's pawn on c4 is now a target: you will play Nf3, Nbd2, Be2, castle, then b3 to break it, or e4 when Black allows it. [%cal Gb2b3]}`,
        plan:
          'Finish development with Nf3, Nbd2, Be2 and O-O. Then attack the c4 pawn with b3, or prepare the e3-e4 break with Nd2 and f3. Black has given up the tension on d4, so you have no weaknesses and a free hand in the centre.',
      },
      {
        id: 'london-nc3-trick',
        name: 'Early ...Qb6: the Nc3! counterattack',
        pgn: `1.d4 d5 2.Bf4 c5 3.e3 Qb6 {Black hits b2 before playing ...Nc6. This is the moment for a counterattack instead of defending.}
4.Nc3 {The one time Nc3 is right in the London! It attacks d5, and if Black takes on b2 the knight jumps to b5. [%cal Gc3b5,Gf4c7]}
Qxb2 {Greedy, and dangerous for Black.} 5.Nb5 {Now Nc7+ forking king and rook is threatened: both the knight and the f4 bishop hit c7 (Black's c-pawn has left c7). Rb1 next can also trap the queen. [%cal Gb5c7,Gf4c7,Ga1b1]}`,
        plan:
          'You have sacrificed a pawn for a big lead in development. Play Rb1 to chase the queen, Nc7+ when it wins material, and Nf3, Bd3, O-O. Most club players lose material quickly here. If Black does not take on b2 (4...c4 or 4...Nf6), play Nf3, Be2, O-O and Rb1 to protect b2 calmly.',
      },
      {
        id: 'london-kid',
        name: 'vs King\'s Indian setup (...g6, ...Bg7, ...d6)',
        pgn: `1.d4 Nf6 {You can play the London against 1...Nf6 too.} 2.Bf4 {Same setup as always: the bishop comes out before e3.} g6 {Black goes for a King's Indian setup and will aim for ...e5.}
3.e3 {The pyramid starts.} Bg7 4.Nf3 {Controls e5, where Black wants to break with ...e5.} O-O 5.Be2 {Against ...g6 the bishop is better on e2: d3 would just hit the solid g6 pawn.} d6 {Preparing ...e5 or ...Nh5.}
6.h3 {Important against the King's Indian: the bishop now has h2 as a retreat when Black plays ...Nh5 or ...e5, and ...Bg4 is ruled out. [%cal Gf4h2]}
c5 7.c3 {Solid as always: d4 is protected twice.} Nc6 8.O-O {Black will try ...e5 or ...Qb6. Your bishop pins down the d6 pawn and e5 square from f4 or h2. [%cal Gf4d6]}`,
        plan:
          'Play Nbd2, Bh2 if needed, and a4 or Qb3 to gain queenside space. If Black pushes ...e5 and you can take dxe5 dxe5, the d-file opens and your rook comes to d1. Avoid a kingside pawn race: your king is safe, so open the centre or the queenside instead.',
      },
      {
        id: 'london-symmetric',
        name: 'vs the mirror London (...Bf5): c4 and Qb3',
        pgn: `1.d4 d5 2.Bf4 Nf6 3.e3 Bf5 {Black copies you. But their light-squared bishop has left the queenside, so b7 is now weak.}
4.c4 {Switch plans: hit d5 and prepare Qb3 against b7. [%cal Gd1b3,Gb3b7]} e6 5.Nc3 {More pressure on d5.} c6 {Black solidifies d5.}
6.Qb3 {The queen hits b7 and adds pressure on d5. [%cal Gb3b7]} Qb6 {Black offers a queen trade to cover b7.}
7.c5 {Gain space with tempo: the black queen is attacked.} Qxb3 8.axb3 {The doubled pawn is good here: the a-file is open for your rook, and b3-b4-b5 can roll forward against Black's queenside. [%cal Gb3b4,Gb4b5]}`,
        plan:
          'Play for a queenside minority-style push: b4, b5 and Ra1 pressure on a7. Your space on the queenside means Black\'s pieces are cramped there. In the endgame-like position, centralise the king and keep the c5 pawn protected (b4, Bd6 ideas).',
      },
    ],
  },

  // ------------------------------------------------------------------ Queen's Gambit
  {
    id: 'qg',
    name: 'Queen\'s Gambit',
    side: 'white',
    eco: 'D06-D37',
    tagline: '1.d4 d5 2.c4: challenge Black\'s centre from the side and play for lasting pressure.',
    entry: '1.d4 d5',
    idea:
      'After 1.d4 d5, the c4 pawn attacks d5 to lure it away from the centre. It is not a real gambit: if Black takes on c4, you usually win the pawn back with e3 and Bxc4. White plays for small, long-lasting advantages: more space, pressure on d5, and pawn breaks (the minority attack, or e4) that create weaknesses in Black\'s camp.',
    structure:
      'Against the Queen\'s Gambit Declined (2...e6) this repertoire uses the Exchange Variation (cxd5 exd5), which creates the famous Carlsbad structure: Black has pawns on c6/d5 against your d4/e3. You have a half-open c-file, Black has a half-open e-file. Your main plan is the minority attack: push b4-b5 with two pawns against three to leave Black with a weak pawn on c6 or d5.',
    plans: [
      'Minority attack (Carlsbad structure): Rb1, b4, a4 and b5, then attack the weak pawn left on c6 or the d5 pawn with Rc1, Qb3 and Na4-c5.',
      'Pin with Bg5 and put the queen on c2: it stops ...Bf5 (Black\'s best way to trade their problem bishop) and aims at h7.',
      'Against the Queen\'s Gambit Accepted: never try to hold the c4 pawn back with b4/a4 tricks. Play e3 and Bxc4, or punish ...b5 greed with a4 and Qf3.',
      'Against the Slav: a4 to stop ...b5, win the pawn back with Bxc4, then prepare e3-e4 with Qe2 and Rd1.',
    ],
    theirPlans: [
      'In the Carlsbad, Black attacks on the kingside: ...Nf8-g6 or ...Ne4, ...Bd6 and sometimes ...Qh4. Keep a knight or bishop ready to defend (Nf3, Bd3) and do not rush the minority attack if your king is under fire.',
      'Black wants to trade their "bad" light-squared bishop with ...Bf5 or ...Bg4. Qc2 stops ...Bf5.',
      'In the Queen\'s Gambit Accepted and Slav: ...b5 to hold the extra pawn, or a quick ...c5 to free the game.',
      'In the Albin Countergambit (2...e5): ...d4 to cramp you, ...Bb4+ tricks and a queenside castle followed by a pawn storm.',
    ],
    pitfalls: [
      'The Elephant Trap: in QGD positions with your bishop on g5 and Black\'s knight on d7, do not grab the d5 pawn with Nxd5?? Black plays ...Nxd5!, and if Bxd8 then ...Bb4+ wins your queen back with interest. Black ends a piece up.',
      'In the Albin, never play e3?: after ...Bb4+ Bd2 dxe3! Bxb4?? exf2+ Ke2 fxg1=N+! (the Lasker Trap) Black wins. Play Nf3 and g3 instead.',
      'If Black answers 1.d4 with 1...Nf6, the Queen\'s Gambit is not available: play 2.Bf4 and your London System, which is already in your repertoire.',
    ],
    lines: [
      {
        id: 'qg-exchange',
        name: 'QGD Exchange: the minority attack',
        pgn: `1.d4 {Take the centre and control e5 and c5.} d5 2.c4 {Attack d5 from the side. If Black takes on c4, the pawn usually comes back after e3 and Bxc4. [%cal Gc4d5]}
e6 {The Queen's Gambit Declined: Black holds d5 with a pawn, but locks in the c8 bishop.}
3.Nc3 {More pressure on d5.} Nf6 4.cxd5 {The Exchange Variation. You fix the pawn structure early so you know your plan: the minority attack.}
exd5 {Now the Carlsbad structure: your d4/e3 against Black's c6/d5 (after ...c6). Black's light-squared bishop is free, but the pawn structure favours your queenside play.}
5.Bg5 {Pin the knight, increasing the pressure on d5. [%cal Gg5f6,Gf6d5]} c6 {Black solidifies d5 and opens the d8-a5 diagonal for the queen.}
6.Qc2 {Stops ...Bf5, Black's best way to trade their problem bishop, and eyes h7. [%cal Gc2h7,Rc8f5]} Be7 7.e3 {Opens the way for the f1 bishop to d3.} Nbd7 8.Bd3 {Your bishop also hits h7 and now controls f5. Black's c8 bishop has no good square.}
O-O 9.Nf3 {Development first: the knight controls e5 and protects the king.} Re8 10.O-O {King safe. Now the queenside plan.} Nf8 {A typical regrouping: the knight heads for g6 or e6 to defend and support kingside play.}
11.Rab1 {Rook behind the b-pawn: the minority attack starts with b4 and b5. Two pawns against three will leave Black with a weak pawn on c6 or d5. [%cal Gb2b4,Gb4b5]}`,
        plan:
          'Push b4, a4 (if needed) and b5. After bxc6 bxc6 (or ...cxb5) Black is left with a backward c6 pawn or an isolated d5 pawn. Pile up on it: Rfc1, Qa4 or Qb3, Na4-c5. Keep an eye on Black\'s kingside play (...Ne4, ...Ng6, ...Bd6); trading Black\'s dark-squared bishop with Bxf6 or Bxe7 reduces it.',
      },
      {
        id: 'qg-slav',
        name: 'Slav: a4, Bxc4 and the e4 break',
        pgn: `1.d4 d5 2.c4 c6 {The Slav: Black defends d5 and keeps the c8 bishop free (no ...e6 yet).}
3.Nf3 {Develop first. 3.Nf3 controls e5 and keeps options open.} Nf6 4.Nc3 {Another attacker on d5 and the e4 square.} dxc4 {Black takes the pawn and hopes to hold it with ...b5.}
5.a4 {Stops ...b5 for good. You will win the c4 pawn back with e3 and Bxc4. [%cal Ra4b5]} Bf5 {Black develops the bishop outside the pawn chain before playing ...e6.}
6.e3 {Opens the f1 bishop's path to c4.} e6 7.Bxc4 {Pawn regained, with more space and a good centre.} Bb4 {Black pins your c3 knight to stop e4.}
8.O-O {Castle before starting the central plan.} O-O 9.Qe2 {Preparing Rd1 and the e3-e4 break, which will gain space and hit the f5 bishop. [%cal Ge3e4,Gf1d1]}`,
        plan:
          'Play Rd1, then e4 (preparing it with Nh4 to chase the f5 bishop if needed). Once e4 is in, you have a big centre and Black\'s pieces are pushed back. If Black trades on c3, recapture bxc3 and your centre gets even stronger.',
      },
      {
        id: 'qg-semislav',
        name: 'Semi-Slav: the calm Qc2 setup',
        pgn: `1.d4 d5 2.c4 c6 3.Nf3 Nf6 4.Nc3 e6 {The Semi-Slav: a solid pawn triangle c6-d5-e6. Black often prepares ...dxc4 and ...b5, or ...e5.}
5.e3 {Solid. You keep your pawn structure and develop quickly.} Nbd7 6.Qc2 {The anti-Meran: the queen controls e4 and makes ...dxc4 and ...b5 less attractive. [%cal Gc2e4]}
Bd6 7.Bd3 {If Black now takes on c4, Bxc4 gains time. Your bishop and queen aim at h7. [%cal Gd3h7]} O-O 8.O-O {Ready for the e3-e4 break.}`,
        plan:
          'The main plan is e3-e4, prepared by b3/Bb2 or by Rd1. If Black plays ...dxc4 Bxc4 and ...e5, look for d4-d5 or dxe5 to open the d-file for your rooks. If Black plays ...e5 early, keep the tension and answer with cxd5 or e4 at the right moment.',
      },
      {
        id: 'qg-accepted',
        name: 'Queen\'s Gambit Accepted: classical setup',
        pgn: `1.d4 d5 2.c4 dxc4 {Black takes, giving up the centre for now to develop freely.}
3.e3 {The simplest way: the f1 bishop is ready to take back on c4.} Nf6 4.Bxc4 {Pawn back. You have the better centre.}
e6 5.Nf3 {Develop and keep an eye on e5 and d4.} c5 {Black's key freeing move: attack d4 right away.} 6.O-O {King safety first.} a6 {Black prepares ...b5 to gain space and develop the c8 bishop to b7.}
7.Qe2 {Preparing Rd1 behind the d-pawn and the e3-e4 push. [%cal Ge3e4]} b5 8.Bb3 {The bishop retreats but stays on the a2-g8 diagonal, aiming at e6 and f7.} Bb7 9.Rd1 {The rook supports the d-pawn. The d4-d5 break is in the air, and your bishop on b3 pushes against e6. [%cal Gd4d5,Gb3e6]}`,
        plan:
          'Play Nc3, then look for d4-d5 or e3-e4. If Black takes on d4 (...cxd4), recapture with exd4 to get an isolated queen\'s pawn that supports Ne5 and Bg5 attacks. Pieces aim at Black\'s king while Black\'s queenside development lags.',
      },
      {
        id: 'qg-accepted-trap',
        name: 'QGA trap: when Black tries to keep the pawn',
        pgn: `1.d4 d5 2.c4 dxc4 3.e3 b5 {Black tries to keep the extra pawn. This is a mistake.}
4.a4 {Hit the b5 pawn's support.} c6 {Black defends b5 once more.} 5.axb5 {Take on b5. After ...cxb5 the c6 square is empty, and that opens a long diagonal.} cxb5
6.Qf3 {The long diagonal f3-a8 is open: the queen attacks the a8 rook. Black has to give up a piece (6...Nc6 7.Qxc6+ or 6...Bb7 7.Qxb7). [%cal Gf3a8]}`,
        plan:
          'You win at least a piece. Lesson: when Black grabs the c4 pawn and tries to hold it with ...b5, undermine with a4 and look for the long diagonal. Do not chase the c4 pawn too early; it falls by itself once b5 is gone.',
      },
      {
        id: 'qg-albin',
        name: 'Albin Countergambit (2...e5): Nf3 and g3',
        pgn: `1.d4 d5 2.c4 e5 {The Albin Countergambit, a club favourite with lots of traps.}
3.dxe5 {Take the pawn.} d4 {The point: the d4 pawn cramps you and takes away c3 and e3 from your knights. Now 4.e3? would walk into ...Bb4+ and the Lasker Trap.}
4.Nf3 {Safe and best: develop and attack d4.} Nc6 {Black defends d4 and attacks e5.} 5.g3 {The bishop goes to g2, where it attacks along the long diagonal towards b7. [%cal Gf1g2,Gg2b7]}
Be6 6.Nbd2 {Supporting e4 and keeping d4 under watch. The knight can go to b3 later.} Qd7 7.Bg2 {The bishop on the long diagonal is your best attacker against a king on c8.} O-O-O {Black castles long and wants to attack your king with ...Bh3 and ...h5.}
8.O-O {You are a pawn up. Your attack on Black's queenside king comes first: Qa4, b4 and b5. [%cal Gd1a4,Gb2b4]}`,
        plan:
          'Race on the queenside: Qa4, b4-b5 and Rb1 against the black king on c8, with the g2 bishop raking towards b7. Hold the extra e5 pawn when it is easy, but give it back if it gains time for your attack.',
      },
    ],
  },

  // ------------------------------------------------------------------ Modern Scandinavian
  {
    id: 'scandi',
    name: 'Modern Scandinavian',
    side: 'black',
    eco: 'B01',
    tagline: '1.e4 d5 2.exd5 Nf6: recapture with the knight and get fast, active development.',
    entry: '1.e4 d5 2.exd5',
    idea:
      'Black strikes at e4 with the d-pawn on move one. After 2.exd5, instead of recapturing with the queen (where it gets chased by Nc3), Black plays 2...Nf6 and takes back with the knight. Black gets quick, harmonious development and puts pressure on White\'s d4 pawn with ...Bg4, ...Nc6 and ...e6 or ...g6.',
    structure:
      'Once the d5 pawn is gone, White has a d-pawn against Black\'s e-pawn: a half-open d-file for Black, half-open e-file for White. Black has no weaknesses and a free light-squared bishop; White has a bit more space. If White builds a big centre with c4 and d4, those pawns become targets.',
    plans: [
      'Pin and pressure d4: ...Bg4 pins the f3 knight (its defender), ...Nc6 hits d4, then ...e6, ...Be7 (or ...Bb4), ...O-O and ...Qd7 / ...Rd8.',
      'Against a big centre (c4 + d4): knight to b6, then ...g6, ...Bg7, ...O-O, ...Nc6 and ...Bg4. The d4 pawn is hit by everything. When White plays c4-c5, the knight jumps back to d5.',
      'Freeing breaks: ...c5 or ...e5 when White\'s centre is overextended.',
      'Trade the bishop for the f3 knight (...Bxf3) when it wins the d4 pawn or ruins White\'s kingside pawns.',
    ],
    theirPlans: [
      '3.c4: White tries to keep the extra pawn. Play 3...c6 (a gambit for quick development) or 3...e6.',
      '3.Bb5+: answer 3...Bd7 and get the pawn back on d5, often gaining the bishop pair.',
      'c4-c5 to chase the b6 knight, and d4-d5 to gain space. Meet d5 with ...Bxf3 and ...Ne5, or ...e6 to break it.',
      'h3 and g4 to kick the g4 bishop: fine for Black, it weakens White\'s king.',
    ],
    pitfalls: [
      'Do not recapture on d5 with the queen in this system: Nc3 gains time on it.',
      'When White kicks the g4 bishop with h3 and g4, decide calmly: ...Bxf3 is often simplest. If you retreat to g6, check that Ne5 does not hit the bishop with tempo.',
      'Do not let your knight get stuck on b6 if White plays c5: go back to d5, an excellent outpost.',
    ],
    lines: [
      {
        id: 'scandi-bg4',
        name: '3.d4 Nxd5: the ...Bg4 and ...e6 setup',
        pgn: `1.e4 d5 {Hit e4 immediately. White's best is to take.} 2.exd5 Nf6 {The Modern Scandinavian: instead of 2...Qxd5, Black will take back with the knight, so no tempo is lost to Nc3.}
3.d4 {White's most natural move: take the centre.} Nxd5 {The pawn comes back. Black's knight is well placed in the centre.}
4.Nf3 Bg4 {Pin the f3 knight, which is the main defender of d4. [%cal Gg4f3,Gf3d4]}
5.Be2 e6 {Open the f8 bishop and make d5 solid for the knight.} 6.O-O Nc6 {Pile up on d4: the c6 knight and the pinned f3 knight. [%cal Gc6d4]}
7.c4 {White kicks the knight.} Nb6 {The knight retreats to b6, where it hits c4 and can come back to d5 or go to d7. Watch for 8.d5: then 8...exd5 9.cxd5 Bxf3 10.Bxf3 Ne5 gives you good play.}
8.Nc3 Be7 {Calm development. The bishop can come to f6 later to add pressure on d4.} 9.Be3 O-O {Fully developed. Now ...Bf6, ...Qd7 and ...Rad8 put pressure on d4. [%cal Ge7f6,Gd8d7]}`,
        plan:
          'Put pressure on d4 with ...Bf6, ...Qd7 or ...Qe8 and ...Rad8. If White plays d5, react with ...exd5 and ...Bxf3 followed by ...Ne5 or ...Ne7. If White plays b3 to support c4, ...a5-a4 can hit the queenside. A trade on f3 (...Bxf3) is often right once it wins material or wrecks White\'s pawns.',
      },
      {
        id: 'scandi-g6',
        name: '4.c4 Nb6: fianchetto vs the big centre',
        pgn: `1.e4 d5 2.exd5 Nf6 3.d4 Nxd5 4.c4 {White builds a big centre with c4 and d4 and kicks the knight right away.}
Nb6 {The knight stays active: it eyes c4 and d5. If White ever plays c5, it jumps back to d5.}
5.Nf3 g6 {Against a big centre, the fianchetto is ideal: the g7 bishop will hit d4 from a safe distance. [%cal Gf8g7,Gg7d4]}
6.Nc3 Bg7 {The bishop hits d4 from far away, and it also protects your king.} 7.Be3 {White protects d4.} O-O {King safe; next, more pressure on d4.} 8.Be2 Nc6 {Now d4 is attacked by the knight and the g7 bishop.} 9.O-O Bg4 {The last attacker: if the f3 knight leaves or gets traded, d4 falls. [%cal Gg4f3,Gc6d4,Gg7d4]}`,
        plan:
          'Keep the pressure on d4: ...Bxf3 when it wins the pawn, ...e5 or ...Qd7 and ...Rd8. If White plays d5, the knight goes to e5 or a5 (hitting c4) and the g7 bishop rakes the long diagonal. If White plays b3 to support c4, ...a5-a4 breaks open the queenside.',
      },
      {
        id: 'scandi-c4',
        name: '3.c4: the gambit with 3...c6',
        pgn: `1.e4 d5 2.exd5 Nf6 3.c4 {White tries to keep the extra pawn.} c6 {Offer a gambit: Black gets quick development. If 4.d4 cxd5, you reach a Caro-Kann Panov structure with equal chances.}
4.dxc6 {White grabs a second pawn.} Nxc6 {Black has given a pawn but has two developed pieces, an open d-file and a weak d4 square to aim at. [%cal Gc6d4]}
5.Nc3 e5 {Take space and open the f8 bishop. White's d-pawn will be weak on d3.} 6.d3 Bc5 {The bishop aims at f2, the weakest point in White's camp. [%cal Gc5f2]}`,
        plan:
          'Use the lead in development: ...O-O, ...Bf5 or ...Bg4, ...Qb6 or ...Qd7 and ...Rad8 against the backward d3 pawn. Watch the d4 outpost for your knight (...Nd4). White is a pawn up but is behind in development; open lines before White can castle comfortably.',
      },
      {
        id: 'scandi-bb5',
        name: '3.Bb5+ Bd7 4.Bc4: getting the pawn back',
        pgn: `1.e4 d5 2.exd5 Nf6 3.Bb5+ {Check, trying to keep the d5 pawn.} Bd7 {Block with the bishop. White's bishop now has to decide.}
4.Bc4 {Holding on to d5.} Bg4 {Clever: this provokes f3, which weakens White's kingside (the e1-h4 diagonal and e3).}
5.f3 Bf5 {The bishop goes back to a great diagonal, and White's f3 pawn takes the best square away from the g1 knight.}
6.Nc3 Nbd7 {The knight heads for b6 to hit c4 and win d5 back. [%cal Gd7b6,Gb6c4]} 7.Nge2 Nb6 {Now ...Nxc4 or ...Nbxd5 wins the pawn back, often with the bishop pair.}`,
        plan:
          'Win back the pawn on d5 (taking with the b6 knight or trading on c4 first). Then develop with ...e6 or ...g6, castle, and use the weakened e3 square and dark squares around White\'s king. Your light-squared bishop on f5 is excellent.',
      },
      {
        id: 'scandi-be2',
        name: '3.Bb5+ Bd7 4.Be2: the quiet retreat',
        pgn: `1.e4 d5 2.exd5 Nf6 3.Bb5+ Bd7 4.Be2 {White gives the pawn back calmly.} Nxd5 {Pawn regained, with a good knight in the centre.} 5.d4 Bf5 {The bishop comes out before ...e6 closes it in.}
6.Nf3 e6 {Now that the bishop is out, ...e6 is the solid Caro-Kann-like structure.} 7.O-O Be7 {Get ready to castle.} 8.c4 {White kicks the knight.} Nf6 {The knight retreats to f6, protecting the king. You have a comfortable, harmonious position. [%cal Gf5b1]}`,
        plan:
          'Castle, then ...Nc6 or ...Nbd7, ...c6 and ...Qc7 is a sound, Caro-Kann-like setup with your bishop actively placed on f5. Aim for ...c5 to challenge d4 once you are castled.',
      },
    ],
  },

  // ------------------------------------------------------------------ Dutch Classical
  {
    id: 'dutch',
    name: 'Dutch Defence, Classical',
    side: 'black',
    eco: 'A90-A99',
    tagline: '1.d4 f5: grab e4, castle, then ...Qe8-h5 and ...e5 for a kingside attack.',
    entry: '1.d4',
    idea:
      'With 1...f5 Black controls e4 and plans to attack on the kingside. The Classical setup is ...Nf6, ...e6, ...Be7, ...O-O and ...d6. The queen swings to the kingside via e8 (to h5 or g6), and Black prepares the ...e5 break to free the c8 bishop and open lines toward White\'s king.',
    structure:
      'Black\'s pawns on d6, e6 and f5 control e4 and e5, but the e6 pawn and the e5 square can become weak, and the h5-e8 diagonal leads to your king. The ...e5 break is the key moment: it frees your position and turns the game into an attacking middlegame.',
    plans: [
      'Queen manoeuvre: ...Qe8 then ...Qh5 (attacking with ...Ng4, ...f4) or ...Qg6 (supporting ...e5 and eyeing g2).',
      'The ...e5 break: prepared by ...d6, ...Qe8 and ...Nc6 or ...Nbd7. It frees your c8 bishop and opens the f-file.',
      'Use the e4 square: ...Ne4 trades White\'s pieces and supports a kingside push with ...g5.',
      'Against b3/Ba3 setups: ...a5 and ...Na6, so ...Nb4 or ...c6 cover the queenside before attacking.',
    ],
    theirPlans: [
      'e2-e4: White\'s main break, prepared by Nc3 and Re1 or Qc2. Take with ...fxe4 and recapture actively, or meet it with ...e5 yourself.',
      'The long diagonal: the g2 bishop presses on b7 and e6, and d4-d5 can make it stronger.',
      'Anti-Dutch tries: the Staunton Gambit (2.e4), 2.Bg5 and 2.Nc3. Each one needs a precise answer, covered in the lines below.',
      'Checks on the e8-h5 diagonal (Qh5+) when f7 and g6 are weak.',
    ],
    pitfalls: [
      'After 1.d4 f5 2.Bg5 h6 3.Bh4 g5 4.e4!?, never play 4...gxh4?? because 5.Qh5 is checkmate. Play 4...Nf6 instead.',
      'Do not push ...g5 or ...h6 without checking the e8-h5 diagonal: your king is exposed there.',
      'Do not play ...e5 before it is supported: White\'s dxe5 dxe5 and Qxd8 or a knight landing on e6 can hurt.',
    ],
    lines: [
      {
        id: 'dutch-re1',
        name: 'Ilyin-Zhenevsky: ...Qe8 vs Re1 and e4',
        pgn: `1.d4 f5 {Control e4 and prepare a kingside attack.} 2.c4 Nf6 {Develop and control e4 again.} 3.g3 {White's main setup: the bishop on g2 will press on e4 and the long diagonal.}
e6 {Open the f8 bishop and control d5.} 4.Bg2 Be7 {The bishop goes to e7 in the Classical; it can come to f6 or h4, or d8 later.} 5.Nf3 O-O {Get the king safe first.}
6.O-O d6 {The Ilyin-Zhenevsky (Classical) setup: d6 controls e5 and prepares ...e5.} 7.Nc3 Qe8 {The key move. The queen heads for h5 or g6, and supports ...e5. [%cal Ge8h5,Ge8g6,Ge6e5]}
8.Re1 {White prepares e2-e4.} Qg6 {The queen eyes the e4 square and g2, and keeps ...e5 in reserve. [%cal Gg6e4]}
9.e4 {White makes the break.} fxe4 {Take: the f-file opens for your rook.} 10.Nxe4 Nxe4 {Trade pieces: you have less space, so exchanges help you.} 11.Rxe4 {Trades have relieved Black's position. Now ...Nc6, ...Bf6 and ...e5 come with tempo. [%cal Gb8c6,Ge7f6,Ge6e5]}`,
        plan:
          'Play ...Nc6 or ...Nd7, ...Bf6 and ...e5 to free your c8 bishop. The open f-file belongs to you: double rooks there. Watch for Nh4 hitting your queen and Qe2 pressure on e6.',
      },
      {
        id: 'dutch-b3',
        name: 'Ilyin-Zhenevsky vs b3 and Ba3',
        pgn: `1.d4 f5 2.c4 Nf6 3.g3 e6 4.Bg2 Be7 5.Nf3 O-O 6.O-O d6 7.Nc3 Qe8
8.b3 {White plans Ba3 to pressure d6 and trade off your good dark-squared bishop.} a5 {Gain space and prepare ...Na6-b4, an annoying knight for White. [%cal Ga7a5]}
9.Ba3 Na6 {The knight covers c7 and b4. Now you can turn to the kingside: ...Qh5 and ...e5. [%cal Ga6b4,Ge8h5]}`,
        plan:
          'Follow up with ...Qh5, ...Bd8 (to keep the bishop) and ...e5. Your knight on a6 can jump to b4. White\'s Ba3 pressure on d6 is less dangerous once ...c6 and ...Bd8 are played.',
      },
      {
        id: 'dutch-staunton',
        name: 'Staunton Gambit (2.e4): solid development',
        pgn: `1.d4 f5 2.e4 {The Staunton Gambit: White sacrifices a pawn to open lines against your king.} fxe4 {Take it.}
3.Nc3 Nf6 {Defend e4 and develop.} 4.Bg5 {White pins and pressures e4.} e6 {Solid: the f8 bishop is free and d5 is covered.}
5.Nxe4 Be7 {Unpin. If White takes on f6, you recapture with the bishop.} 6.Bxf6 Bxf6 {Recapture with the bishop: you get the bishop pair.} 7.Nf3 O-O {Material is level, you have the bishop pair and safe king. Next is ...d5 or ...b6 and ...Bb7. [%cal Gd7d5,Gc8b7]}`,
        plan:
          'You have the bishop pair and a solid position. Play ...d5 to kick the knight, or ...b6, ...Bb7 and ...Nc6. Your rook uses the half-open f-file.',
      },
      {
        id: 'dutch-bg5',
        name: '2.Bg5: ...h6 and ...g5 (careful!)',
        pgn: `1.d4 f5 2.Bg5 {An anti-Dutch: White wants to take on f6 or annoy you.} h6 {Ask the bishop.}
3.Bh4 g5 {Kick it again. Warning: if White now plays 4.e4!?, answer 4...Nf6! (never 4...gxh4?? 5.Qh5#). [%cal Rd1h5]}
4.Bg3 Nf6 {Develop and control e4 and h5.} 5.e3 d6 {Solid: your pawns control e5 and you can play ...Bg7 or ...e6 next. [%cal Gf8g7]}`,
        plan:
          'Continue with ...Bg7 or ...e6, then ...Nc6 or ...Nbd7. Keep in mind that your king is a bit loose: castle short only when it is safe, or keep the king in the centre and use your kingside space (...Nh5 to chase the g3 bishop).',
      },
    ],
  },
];
