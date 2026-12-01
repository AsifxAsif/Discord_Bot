// games/catalog.js
// type: 'external' -> opens in new tab. type: 'hosted' -> loads /games/<slug>/index.html inside Activity.
const GAMES = [{
		id: 'clutch-club',
		name: 'Clutch Club',
		icon: '🎯',
		description: 'Fast-paced multiplayer party games in your browser.',
		tags: ['multiplayer', 'party'],
		type: 'external',
		url: 'https://www.clutchclub.fun/',
	}, {
		id: 'chess',
		name: 'Chess',
		icon: '♟️',
		description: 'Play chess against the computer or a friend.',
		tags: ['strategy', 'classic'],
		type: 'external',
		url: 'https://lichess.org/',
	}, {
		id: '2048',
		name: '2048',
		icon: '🔢',
		description: 'Slide and merge tiles to reach 2048.',
		tags: ['puzzle', 'solo'],
		type: 'external',
		url: 'https://play2048.co/',
	}, {
		id: 'sudoku',
		name: 'Sudoku',
		icon: '🧩',
		description: 'Classic number puzzle, fresh board every day.',
		tags: ['puzzle', 'solo'],
		type: 'external',
		url: 'https://sudoku.com/',
	}, {
		id: 'skribbl',
		name: 'Skribbl.io',
		icon: '✏️',
		description: 'Draw and guess with friends.',
		tags: ['multiplayer', 'party'],
		type: 'external',
		url: 'https://skribbl.io/',
	}, {
		id: 'gartic',
		name: 'Gartic Phone',
		icon: '📞',
		description: 'The telephone game with drawing.',
		tags: ['multiplayer', 'party'],
		type: 'external',
		url: 'https://garticphone.com/',
	},
	// Example of a HOSTED game you drop into activity/public/games/<id>/index.html
	// {
	//   id: 'my-hosted-game',
	//   name: 'My Hosted Game',
	//   icon: '🕹️',
	//   description: 'Runs inside the Activity.',
	//   tags: ['solo'],
	//   type: 'hosted',
	//   path: '/games/my-hosted-game/index.html',
	// },
];
module.exports = {
	GAMES
};
