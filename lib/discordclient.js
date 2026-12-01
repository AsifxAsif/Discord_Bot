let client = null;

function setClient(c) {
	client = c;
}

function getClient() {
	return client;
}
module.exports = {
	setClient,
	getClient
};
