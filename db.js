require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({
    host: 'localhost',
    database: 'inolab',
    port: 5432,
    user: "Ashish",
    password:"12345"
});

pool.connect()
    .then(() => console.log('✅ Connected to PostgreSQL!'))
    .catch(err => console.error('❌ Connection error:', err.stack));

// pool.on("connect", () => {
//     console.log("Connected to PostgresSQL!");
// });
//
// pool.on('error', (err) => {
//     console.error('Unexpected PostgresSQL error:', err);
//     process.exit(-1); // Exit process to prevent hanging connections
// });

module.exports = pool;