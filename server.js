const express = require("express");
const dotenv = require("dotenv");

// Load environment variables before importing configuration.
dotenv.config();

const cors = require("cors");
const swaggerUi = require("swagger-ui-express");
const swaggerSpec = require("./config/swagger");

// Import API routes.
const authRoutes = require("./routes/authRoutes");
const inviteRoutes = require("./routes/inviteRoutes");
const projectRoutes = require("./routes/projectRoutes");
const employeeRoutes = require("./routes/employeeRoutes");
const ticketRoutes = require("./routes/ticketRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const statusRoutes = require("./routes/statusRoutes");
const priorityRoutes = require("./routes/priorityRoutes");
const profileRoutes = require("./routes/profileRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const commentRoutes = require("./routes/commentRoutes");
const ticketActivityRoutes = require("./routes/ticketActivityRoutes");
const deletedTicketRoutes = require("./routes/deletedTicketRoutes");
// Initialize the Express application.
const app = express();
const PORT = process.env.PORT || 5000;

// Configure CORS.
// This allows frontend applications from different origins to call the API.
// Restrict the allowed origins before using this configuration in production.
app.use(cors());

// Handle incoming JSON request bodies.
app.use(express.json());

// Expose the OpenAPI specification for Postman.
app.get("/openapi.json", (req, res) => {
    res.status(200).json(swaggerSpec);
});

// Serve the Swagger UI.
app.use(
    "/api-docs",
    swaggerUi.serve,
    swaggerUi.setup(swaggerSpec)
);

// Register API routes.
app.use("/api/auth", authRoutes);
app.use("/api/auth", inviteRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/statuses", statusRoutes);
app.use("/api/priorities", priorityRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/tickets", commentRoutes);
app.use("/api/tickets", ticketActivityRoutes);
app.use("/api/tickets", deletedTicketRoutes);
// Deleted ticket routes must come before general ticket routes.
app.use("/api/tickets", deletedTicketRoutes);
// Existing ticket routes.
app.use("/api/tickets", ticketRoutes);


// Health-check endpoint.
app.get("/", (req, res) => {
    res.status(200).json({
        message: "Ticketing Tool Backend is running",
        database: "Connected",
        swagger: "Running",
    });
});

// Start the server locally.
if (require.main === module) {
    app.listen(PORT, () => {
        console.log("Ticketing Tool Backend");
        console.log("=================================");
        console.log(`Server:  http://localhost:${PORT}`);
        console.log(`Swagger: http://localhost:${PORT}/api-docs`);
    });
}

// Export the Express application for Vercel.
module.exports = app;