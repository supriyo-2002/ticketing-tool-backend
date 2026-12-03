const { supabaseAdmin } = require("../config/supabase");
const { createNotifications } = require("../services/notificationService");
// Validate UUID values before using them in database queries.
const isValidUUID = (value) => {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  return typeof value === "string" && uuidRegex.test(value);
};
// Check whether a user belongs to the selected project.
const projectMemberExists = async (projectId, userId) => {
  const { data, error } = await supabaseAdmin
    .from("project_members")
    .select("project_member_id")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  return Boolean(data);
};

// Confirm that a project belongs to the authenticated user's organization.
const projectExists = async (projectId, organizationId) => {
  const { data, error } = await supabaseAdmin
    .from("projects")
    .select("project_id")
    .eq("project_id", projectId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data);
};

// Confirm that an assignee belongs to the same organization.
const employeeExists = async (userId, organizationId) => {
  const { data, error } = await supabaseAdmin
    .from("users")
    .select("user_id")
    .eq("user_id", userId)
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data);
};

// Confirm that a status exists.
const statusExists = async (statusId) => {
  const { data, error } = await supabaseAdmin
    .from("statuses")
    .select("status_id")
    .eq("status_id", statusId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data);
};

// Confirm that a priority exists.
const priorityExists = async (priorityId) => {
  const { data, error } = await supabaseAdmin
    .from("priorities")
    .select("priority_id")
    .eq("priority_id", priorityId)
    .maybeSingle();

  if (error) throw error;
  return Boolean(data);
};

// Create a new ticket.
// Create a new Story or Task.
const createTicket = async (req, res) => {
  try {
    // STEP 1: Get the authenticated user's information.
    const { user_id, organization_id } = req.user || {};

    // STEP 2: Read the ticket details from the request body.
    const {
      project_id,
      ticket_type = "TASK",
      parent_ticket_id = null,
      title,
      description,
      status_id,
      priority_id,
      assigned_to = null,
      due_date = null,
    } = req.body || {};

    // STEP 3: Verify authentication.
    if (!user_id || !organization_id) {
      return res.status(401).json({
        success: false,
        message: "Authenticated user or organization is missing.",
      });
    }

    // STEP 4: Validate the ticket type.
    // Only STORY and TASK are supported.
    if (
      typeof ticket_type !== "string" ||
      !["STORY", "TASK"].includes(ticket_type.trim().toUpperCase())
    ) {
      return res.status(400).json({
        success: false,
        message: "ticket_type must be either STORY or TASK.",
      });
    }

    // Normalize the ticket type.
    const normalizedTicketType = ticket_type.trim().toUpperCase();

    // STEP 5: Validate required fields.
    if (!isValidUUID(project_id)) {
      return res.status(400).json({
        success: false,
        message: "A valid project_id is required.",
      });
    }

    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: "Ticket title is required.",
      });
    }

    if (!isValidUUID(status_id) || !isValidUUID(priority_id)) {
      return res.status(400).json({
        success: false,
        message: "Valid status_id and priority_id are required.",
      });
    }

    // STEP 6: Validate optional description.
    if (
      description !== undefined &&
      description !== null &&
      typeof description !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Description must be a string or null.",
      });
    }

    // STEP 7: Validate optional assignee UUID.
    if (
      assigned_to !== null &&
      assigned_to !== undefined &&
      !isValidUUID(assigned_to)
    ) {
      return res.status(400).json({
        success: false,
        message: "assigned_to must be a valid user UUID or null.",
      });
    }

    // STEP 8: Validate optional parent Story UUID.
    if (
      parent_ticket_id !== null &&
      parent_ticket_id !== undefined &&
      !isValidUUID(parent_ticket_id)
    ) {
      return res.status(400).json({
        success: false,
        message: "parent_ticket_id must be a valid UUID or null.",
      });
    }

    // STEP 9: Validate optional due date.
    if (
      due_date !== null &&
      due_date !== undefined &&
      (typeof due_date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(due_date) ||
        Number.isNaN(Date.parse(`${due_date}T00:00:00Z`)) ||
        new Date(`${due_date}T00:00:00Z`).toISOString().slice(0, 10) !==
          due_date)
    ) {
      return res.status(400).json({
        success: false,
        message: "due_date must be a valid date in YYYY-MM-DD format or null.",
      });
    }

    // STEP 10: Validate that the selected project belongs to the organization.
    if (!(await projectExists(project_id, organization_id))) {
      return res.status(400).json({
        success: false,
        message: "The selected project does not exist in your organization.",
      });
    }

    // STEP 11: Verify that the authenticated user belongs to this project.
    if (!(await projectMemberExists(project_id, user_id))) {
      return res.status(403).json({
        success: false,
        message: "You are not a member of the selected project.",
      });
    }

    // STEP 12: Validate the selected status.
    if (!(await statusExists(status_id))) {
      return res.status(400).json({
        success: false,
        message: "The selected status does not exist.",
      });
    }

    // STEP 13: Validate the selected priority.
    if (!(await priorityExists(priority_id))) {
      return res.status(400).json({
        success: false,
        message: "The selected priority does not exist.",
      });
    }

    // STEP 14: Apply Story-specific rules.
    if (normalizedTicketType === "STORY") {
      // A Story cannot have a parent Story.
      if (parent_ticket_id !== null && parent_ticket_id !== undefined) {
        return res.status(400).json({
          success: false,
          message: "A Story cannot have a parent ticket.",
        });
      }

      // A Story cannot be assigned to an employee.
      if (assigned_to !== null && assigned_to !== undefined) {
        return res.status(400).json({
          success: false,
          message: "A Story cannot be assigned to an employee.",
        });
      }
    }

    // STEP 15: Apply Task-specific parent validation.
    if (
      normalizedTicketType === "TASK" &&
      parent_ticket_id !== null &&
      parent_ticket_id !== undefined
    ) {
      // Find the requested parent Story in the same organization and project.
      const { data: parentStory, error: parentError } = await supabaseAdmin
        .from("tickets")
        .select("ticket_id, ticket_type, title")
        .eq("ticket_id", parent_ticket_id)
        .eq("organization_id", organization_id)
        .eq("project_id", project_id)
        .eq("ticket_type", "STORY")
        .is("deleted_at", null)
        .maybeSingle();

      if (parentError) {
        console.error("Parent Story validation error:", parentError.message);

        return res.status(500).json({
          success: false,
          message: "Failed to validate the parent Story.",
        });
      }

      // The parent must exist, be active, and be a Story in this project.
      if (!parentStory) {
        return res.status(400).json({
          success: false,
          message:
            "The selected parent must be an active Story in the same project.",
        });
      }
    }

    // STEP 16: Validate the employee assignment, if provided.
    if (assigned_to !== null && assigned_to !== undefined) {
      // The assignee must belong to the same organization.
      if (!(await employeeExists(assigned_to, organization_id))) {
        return res.status(400).json({
          success: false,
          message: "The selected assignee does not belong to your organization.",
        });
      }

      // The assignee must also belong to the selected project.
      if (!(await projectMemberExists(project_id, assigned_to))) {
        return res.status(400).json({
          success: false,
          message: "The selected assignee is not a member of this project.",
        });
      }
    }

    // STEP 17: Prepare the ticket data for insertion.
    const ticketData = {
      organization_id,
      project_id,
      ticket_type: normalizedTicketType,
      parent_ticket_id:
        normalizedTicketType === "TASK" ? parent_ticket_id : null,
      title: title.trim(),
      description:
        typeof description === "string" ? description.trim() || null : null,
      status_id,
      priority_id,
      assigned_to:
        normalizedTicketType === "TASK" ? assigned_to : null,
      due_date: due_date || null,
      created_by: user_id,
    };

    // STEP 18: Insert the new Story or Task into the tickets table.
    const { data: ticket, error: ticketError } = await supabaseAdmin
      .from("tickets")
      .insert(ticketData)
      .select()
      .single();

    if (ticketError) {
      console.error("Create ticket error:", ticketError.message);

      return res.status(500).json({
        success: false,
        message: "Failed to create the ticket.",
      });
    }

    // STEP 19: Record the ticket creation in the Activity table.
    // This creates a human-readable event for the ticket timeline.
    const activityDescription =
      normalizedTicketType === "STORY"
        ? `Created Story "${ticket.title}".`
        : ticket.parent_ticket_id
          ? `Created Task "${ticket.title}" under a Story.`
          : `Created independent Task "${ticket.title}".`;

    const { error: activityError } = await supabaseAdmin
      .from("ticket_activities")
      .insert({
        ticket_id: ticket.ticket_id,
        organization_id,
        user_id,
        activity_type: "TICKET_CREATED",
        description: activityDescription,
        metadata: {
          ticket_type: normalizedTicketType,
          parent_ticket_id: ticket.parent_ticket_id,
          project_id,
        },
      });

    // The ticket has already been created, so log an Activity failure
    // separately rather than pretending the ticket creation was rolled back.
    const warnings = [];

    if (activityError) {
      console.error("Ticket Activity creation error:", activityError.message);
      warnings.push("Ticket created, but its Activity record could not be saved.");
    }

    // STEP 20: Notify the assignee when a Task is assigned during creation.
    // Stories cannot have assignees, so this only applies to Tasks.
    if (ticket.ticket_type === "TASK" && ticket.assigned_to) {
      try {
        const notificationResult = await createNotifications({
          organizationId: organization_id,
          senderId: user_id,
          recipientIds: [ticket.assigned_to],
          type: "TICKET_ASSIGNED",
          title: "New ticket assigned",
          message: `You have been assigned the ticket: ${ticket.title}.`,
          referenceType: "TICKET",
          referenceId: ticket.ticket_id,
        });

        if (!notificationResult.success) {
          console.error(
            "Ticket assignment notification failed:",
            notificationResult.error
          );
          warnings.push("Ticket created, but the assignment notification failed.");
        }
      } catch (notificationError) {
        console.error(
          "Ticket assignment notification error:",
          notificationError.message
        );
        warnings.push("Ticket created, but the assignment notification failed.");
      }
    }

    // STEP 21: Return the successfully created Story or Task.
    return res.status(201).json({
      success: true,
      message: `${normalizedTicketType === "STORY" ? "Story" : "Task"} created successfully.`,
      data: ticket,
      ...(warnings.length > 0 && { warnings }),
    });
  } catch (error) {
    console.error("Unexpected create ticket error:", error.message);

    return res.status(500).json({
      success: false,
      message: "An unexpected error occurred while creating the ticket.",
    });
  }
};


// Retrieve tickets with filters, pagination, and related details.
const getTickets = async (req, res) => {
  try {
    // STEP 1: Get authenticated user information.
    const { user_id, organization_id, role } = req.user || {};

    if (!user_id || !organization_id) {
      return res.status(401).json({
        success: false,
        message: "Authenticated user or organization is missing.",
      });
    }

    // STEP 2: Read optional query parameters.
    const {
      project_id,
      assigned_to,
      my_tickets,
      created_by_me,
      status_id,
      priority_id,
      ticket_type,
      parent_ticket_id,
      independent,
      search,
      limit = "100",
      offset = "0",
    } = req.query;

    // STEP 3: Validate UUID query parameters.
    const uuidFilters = {
      project_id,
      assigned_to,
      status_id,
      priority_id,
      parent_ticket_id,
    };

    for (const [field, value] of Object.entries(uuidFilters)) {
      if (value !== undefined && !isValidUUID(value)) {
        return res.status(400).json({
          success: false,
          message: `Invalid ${field} format.`,
        });
      }
    }

    // STEP 4: Validate ticket type.
    const normalizedTicketType = ticket_type
      ? ticket_type.toUpperCase()
      : undefined;

    if (
      normalizedTicketType &&
      !["STORY", "TASK"].includes(normalizedTicketType)
    ) {
      return res.status(400).json({
        success: false,
        message: "ticket_type must be either STORY or TASK.",
      });
    }

    // A Story cannot have a parent Story.
    if (normalizedTicketType === "STORY" && parent_ticket_id) {
      return res.status(400).json({
        success: false,
        message: "A Story cannot have a parent ticket.",
      });
    }

    // STEP 5: Validate boolean filters.
    const booleanFilters = {
      my_tickets,
      created_by_me,
      independent,
    };

    for (const [field, value] of Object.entries(booleanFilters)) {
      if (
        value !== undefined &&
        value !== "true" &&
        value !== "false"
      ) {
        return res.status(400).json({
          success: false,
          message: `${field} must be true or false.`,
        });
      }
    }

    // STEP 6: Validate pagination.
    const pageLimit = Number(limit);
    const pageOffset = Number(offset);

    if (
      !Number.isInteger(pageLimit) ||
      pageLimit < 1 ||
      pageLimit > 200
    ) {
      return res.status(400).json({
        success: false,
        message: "limit must be an integer between 1 and 200.",
      });
    }

    if (!Number.isInteger(pageOffset) || pageOffset < 0) {
      return res.status(400).json({
        success: false,
        message: "offset must be a non-negative integer.",
      });
    }

    // STEP 7: Validate search input.
    if (
      search !== undefined &&
      (typeof search !== "string" || search.length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Search must be a string with a maximum of 100 characters.",
      });
    }

    // STEP 8: Start the main tickets query.
    let query = supabaseAdmin
      .from("tickets")
      .select("*", { count: "exact" })
      .eq("organization_id", organization_id)
      .is("deleted_at", null);

    // STEP 9: Restrict EMPLOYEE access to their project memberships.
    // ADMIN can retrieve all tickets in their organization.
    if (role !== "ADMIN") {
      const { data: memberships, error: membershipError } =
        await supabaseAdmin
          .from("project_members")
          .select("project_id")
          .eq("user_id", user_id);

      if (membershipError) {
        console.error("Project membership error:", membershipError.message);

        return res.status(500).json({
          success: false,
          message: "Failed to retrieve project memberships.",
        });
      }

      const accessibleProjectIds = [
        ...new Set((memberships || []).map(item => item.project_id)),
      ];

      // Return an empty result if the employee has no project memberships.
      if (accessibleProjectIds.length === 0) {
        return res.status(200).json({
          success: true,
          message: "No tickets found for this user.",
          count: 0,
          total: 0,
          pagination: {
            limit: pageLimit,
            offset: pageOffset,
          },
          data: [],
        });
      }

      query = query.in("project_id", accessibleProjectIds);
    }

    // STEP 10: Apply optional filters.

    if (project_id) {
      query = query.eq("project_id", project_id);
    }

    if (assigned_to) {
      query = query.eq("assigned_to", assigned_to);
    }

    // Retrieve Tasks assigned to the logged-in user.
    if (my_tickets === "true") {
      query = query
        .eq("ticket_type", "TASK")
        .eq("assigned_to", user_id);
    }

    // Retrieve tickets created by the logged-in user.
    if (created_by_me === "true") {
      query = query.eq("created_by", user_id);
    }

    if (status_id) {
      query = query.eq("status_id", status_id);
    }

    if (priority_id) {
      query = query.eq("priority_id", priority_id);
    }

    if (normalizedTicketType) {
      query = query.eq("ticket_type", normalizedTicketType);
    }

    if (parent_ticket_id) {
      query = query.eq("parent_ticket_id", parent_ticket_id);
    }

    // Retrieve independent Tasks without a parent Story.
    if (independent === "true") {
      query = query
        .eq("ticket_type", "TASK")
        .is("parent_ticket_id", null);
    }

    // Search ticket titles.
    if (search && search.trim()) {
      query = query.ilike("title", `%${search.trim()}%`);
    }

    // STEP 11: Apply sorting and pagination.
    const {
      data: tickets,
      error,
      count: totalCount,
    } = await query
      .order("created_at", { ascending: false })
      .range(pageOffset, pageOffset + pageLimit - 1);

    if (error) {
      console.error("Get tickets error:", error.message);

      return res.status(500).json({
        success: false,
        message: "Failed to retrieve tickets.",
      });
    }

    // Return an empty result without making unnecessary lookup queries.
    if (!tickets || tickets.length === 0) {
      return res.status(200).json({
        success: true,
        message: "Tickets retrieved successfully.",
        count: 0,
        total: totalCount || 0,
        pagination: {
          limit: pageLimit,
          offset: pageOffset,
        },
        data: [],
      });
    }

    // STEP 12: Collect unique related IDs from the retrieved tickets.
    const statusIds = [
      ...new Set(tickets.map(ticket => ticket.status_id).filter(Boolean)),
    ];

    const priorityIds = [
      ...new Set(tickets.map(ticket => ticket.priority_id).filter(Boolean)),
    ];

    const projectIds = [
      ...new Set(tickets.map(ticket => ticket.project_id).filter(Boolean)),
    ];

    const userIds = [
      ...new Set(
        tickets
          .flatMap(ticket => [ticket.assigned_to, ticket.created_by])
          .filter(Boolean)
      ),
    ];

    const parentStoryIds = [
      ...new Set(
        tickets
          .filter(ticket => ticket.ticket_type === "TASK")
          .map(ticket => ticket.parent_ticket_id)
          .filter(Boolean)
      ),
    ];

    const storyIds = tickets
      .filter(ticket => ticket.ticket_type === "STORY")
      .map(ticket => ticket.ticket_id);

    // STEP 13: Fetch related status names.
    let statuses = [];

    if (statusIds.length > 0) {
      const { data, error: statusError } = await supabaseAdmin
        .from("statuses")
        .select("status_id, name")
        .in("status_id", statusIds);

      if (statusError) throw statusError;

      statuses = data || [];
    }

    // STEP 14: Fetch related priority names and levels.
    let priorities = [];

    if (priorityIds.length > 0) {
      const { data, error: priorityError } = await supabaseAdmin
        .from("priorities")
        .select("priority_id, name, level")
        .in("priority_id", priorityIds);

      if (priorityError) throw priorityError;

      priorities = data || [];
    }

    // STEP 15: Fetch assignee and creator details.
    let users = [];

    if (userIds.length > 0) {
      const { data, error: userError } = await supabaseAdmin
        .from("users")
        .select("user_id, name, email")
        .eq("organization_id", organization_id)
        .in("user_id", userIds);

      if (userError) throw userError;

      users = data || [];
    }

    // STEP 16: Fetch project names.
    let projects = [];

    if (projectIds.length > 0) {
      const { data, error: projectError } = await supabaseAdmin
        .from("projects")
        .select("project_id, name")
        .eq("organization_id", organization_id)
        .in("project_id", projectIds);

      if (projectError) throw projectError;

      projects = data || [];
    }

    // STEP 17: Fetch parent Story details.
    let parentStories = [];

    if (parentStoryIds.length > 0) {
      const { data, error: parentError } = await supabaseAdmin
        .from("tickets")
        .select("ticket_id, title, ticket_type")
        .eq("organization_id", organization_id)
        .eq("ticket_type", "STORY")
        .is("deleted_at", null)
        .in("ticket_id", parentStoryIds);

      if (parentError) throw parentError;

      parentStories = data || [];
    }

    // STEP 18: Count active child Tasks for the returned Stories.
    let childTasks = [];

    if (storyIds.length > 0) {
      const { data, error: childError } = await supabaseAdmin
        .from("tickets")
        .select("parent_ticket_id")
        .eq("organization_id", organization_id)
        .eq("ticket_type", "TASK")
        .is("deleted_at", null)
        .in("parent_ticket_id", storyIds);

      if (childError) throw childError;

      childTasks = data || [];
    }

    // STEP 19: Create Maps for efficient matching of related records.
    const statusMap = new Map(
      statuses.map(item => [item.status_id, item])
    );

    const priorityMap = new Map(
      priorities.map(item => [item.priority_id, item])
    );

    const userMap = new Map(
      users.map(item => [item.user_id, item])
    );

    const projectMap = new Map(
      projects.map(item => [item.project_id, item])
    );

    const parentStoryMap = new Map(
      parentStories.map(item => [item.ticket_id, item])
    );

    // Count how many Tasks belong to each Story.
    const childTaskCountMap = new Map();

    childTasks.forEach(task => {
      const parentId = task.parent_ticket_id;

      childTaskCountMap.set(
        parentId,
        (childTaskCountMap.get(parentId) || 0) + 1
      );
    });

    // STEP 20: Attach related details to each ticket.
    const enrichedTickets = tickets.map(ticket => ({
      ...ticket,

      // Status details.
      status: statusMap.get(ticket.status_id) || null,

      // Priority details.
      priority: priorityMap.get(ticket.priority_id) || null,

      // Assignee details.
      assignee: ticket.assigned_to
        ? userMap.get(ticket.assigned_to) || null
        : null,

      // Creator details.
      creator: ticket.created_by
        ? userMap.get(ticket.created_by) || null
        : null,

      // Project details.
      project: projectMap.get(ticket.project_id) || null,

      // Parent Story details for Tasks.
      parent_story: ticket.parent_ticket_id
        ? parentStoryMap.get(ticket.parent_ticket_id) || null
        : null,

      // Number of active child Tasks for Stories.
      ...(ticket.ticket_type === "STORY"
        ? {
            child_task_count:
              childTaskCountMap.get(ticket.ticket_id) || 0,
          }
        : {}),
    }));

    // STEP 21: Return the final response.
    return res.status(200).json({
      success: true,
      message: "Tickets retrieved successfully.",
      count: enrichedTickets.length,
      total: totalCount || 0,
      pagination: {
        limit: pageLimit,
        offset: pageOffset,
      },
      data: enrichedTickets,
    });

  } catch (error) {
    console.error("Unexpected get tickets error:", error.message);

    return res.status(500).json({
      success: false,
      message: "An unexpected error occurred while retrieving tickets.",
    });
  }
};


// GET TICKET BY ID
// Retrieves one ticket with its related details, comments, activities, and history.
const getTicketById = async (req, res) => {
    try {
        // STEP 1: Get the authenticated user's information.
        const { user_id, organization_id, role } = req.user || {};
        const { ticketId } = req.params;

        // STEP 2: Validate authentication and ticket ID.
        if (!user_id || !organization_id) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized. User information is missing."
            });
        }

        if (!isValidUUID(ticketId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID."
            });
        }

        // STEP 3: Retrieve the ticket within the user's organization.
        // Soft-deleted tickets are excluded.
        const { data: ticket, error: ticketError } = await supabaseAdmin
            .from("tickets")
            .select("*")
            .eq("ticket_id", ticketId)
            .eq("organization_id", organization_id)
            .is("deleted_at", null)
            .maybeSingle();

        if (ticketError) throw ticketError;

        if (!ticket) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        // STEP 4: Employees can access tickets only in their assigned projects.
        // ADMIN users can access all tickets in their organization.
        if (role !== "ADMIN") {
            const { data: membership, error: membershipError } =
                await supabaseAdmin
                    .from("project_members")
                    .select("project_member_id")
                    .eq("project_id", ticket.project_id)
                    .eq("user_id", user_id)
                    .maybeSingle();

            if (membershipError) throw membershipError;

            if (!membership) {
                return res.status(403).json({
                    success: false,
                    message: "You do not have access to this ticket."
                });
            }
        }

        // STEP 5: Fetch the ticket's related records.
        // These queries run together to reduce response time.
        const [
            statusResult,
            priorityResult,
            projectResult,
            parentResult,
            childTasksResult,
            commentsResult,
            activitiesResult,
            historyResult
        ] = await Promise.all([
            // Get ticket status.
            supabaseAdmin
                .from("statuses")
                .select("status_id, name")
                .eq("status_id", ticket.status_id)
                .maybeSingle(),

            // Get ticket priority.
            supabaseAdmin
                .from("priorities")
                .select("priority_id, name, level")
                .eq("priority_id", ticket.priority_id)
                .maybeSingle(),

            // Get project information.
            supabaseAdmin
                .from("projects")
                .select("project_id, name, description")
                .eq("project_id", ticket.project_id)
                .eq("organization_id", organization_id)
                .maybeSingle(),

            // Get parent Story when the current ticket is a child Task.
            ticket.parent_ticket_id
                ? supabaseAdmin
                    .from("tickets")
                    .select("ticket_id, title, ticket_type, status_id")
                    .eq("ticket_id", ticket.parent_ticket_id)
                    .eq("organization_id", organization_id)
                    .is("deleted_at", null)
                    .maybeSingle()
                : Promise.resolve({ data: null, error: null }),

            // Get child Tasks when the current ticket is a Story.
            ticket.ticket_type === "STORY"
                ? supabaseAdmin
                    .from("tickets")
                    .select("*")
                    .eq("parent_ticket_id", ticket.ticket_id)
                    .eq("organization_id", organization_id)
                    .eq("ticket_type", "TASK")
                    .is("deleted_at", null)
                    .order("created_at", { ascending: false })
                : Promise.resolve({ data: [], error: null }),

            // Get active comments for this ticket.
            supabaseAdmin
                .from("comments")
                .select("*")
                .eq("ticket_id", ticket.ticket_id)
                .is("deleted_at", null)
                .order("created_at", { ascending: true }),

            // Get activity timeline.
            supabaseAdmin
                .from("ticket_activities")
                .select("*")
                .eq("ticket_id", ticket.ticket_id)
                .eq("organization_id", organization_id)
                .order("created_at", { ascending: false }),

            // Get field-level change history.
            supabaseAdmin
                .from("ticket_history")
                .select("*")
                .eq("ticket_id", ticket.ticket_id)
                .order("created_at", { ascending: false })
        ]);

        // STEP 6: Check whether any related query failed.
        const relatedResults = [
            statusResult,
            priorityResult,
            projectResult,
            parentResult,
            childTasksResult,
            commentsResult,
            activitiesResult,
            historyResult
        ];

        const relatedError = relatedResults.find(result => result.error);

        if (relatedError) throw relatedError.error;

        // STEP 7: Collect user IDs for creator, assignee, comments,
        // activities, history, and child Tasks.
        const relatedUserIds = new Set([
            ticket.created_by,
            ticket.assigned_to,
            ...(commentsResult.data || []).map(item => item.user_id),
            ...(activitiesResult.data || []).map(item => item.user_id),
            ...(historyResult.data || []).map(item => item.user_id),
            ...(childTasksResult.data || []).flatMap(item => [
                item.created_by,
                item.assigned_to
            ])
        ].filter(Boolean));

        // STEP 8: Fetch all related users in one query.
        let users = [];

        if (relatedUserIds.size > 0) {
            const { data: userData, error: usersError } = await supabaseAdmin
                .from("users")
                .select("user_id, name, email, role")
                .eq("organization_id", organization_id)
                .in("user_id", [...relatedUserIds]);

            if (usersError) throw usersError;

            users = userData || [];
        }

        // Create a Map so we can quickly find a user by ID.
        const userMap = new Map(
            users.map(user => [user.user_id, user])
        );

        // STEP 9: Prepare child Tasks with their related information.
        const childTasks = (childTasksResult.data || []).map(child => ({
            ...child,
            assignee: child.assigned_to
                ? userMap.get(child.assigned_to) || null
                : null,
            creator: userMap.get(child.created_by) || null
        }));

        // STEP 10: Prepare comments with their author details.
        const comments = (commentsResult.data || []).map(comment => ({
            ...comment,
            author: userMap.get(comment.user_id) || null
        }));

        // STEP 11: Prepare activity records with actor details.
        const activities = (activitiesResult.data || []).map(activity => ({
            ...activity,
            actor: activity.user_id
                ? userMap.get(activity.user_id) || null
                : null
        }));

        // STEP 12: Prepare field-change history with user details.
        const history = (historyResult.data || []).map(item => ({
            ...item,
            changed_by: item.user_id
                ? userMap.get(item.user_id) || null
                : null
        }));

        // STEP 13: Build the complete ticket response.
        const ticketDetails = {
            ...ticket,

            status: statusResult.data || null,
            priority: priorityResult.data || null,
            project: projectResult.data || null,

            creator: userMap.get(ticket.created_by) || null,

            assignee: ticket.assigned_to
                ? userMap.get(ticket.assigned_to) || null
                : null,

            parent_story: parentResult.data || null,

            child_tasks: childTasks,
            child_task_count: childTasks.length,

            comments,
            activities,
            history
        };

        // STEP 14: Return the complete ticket details.
        return res.status(200).json({
            success: true,
            message: "Ticket details retrieved successfully.",
            data: ticketDetails
        });

    } catch (error) {
        console.error("Get Ticket By ID Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error while retrieving ticket details.",
            error: error.message
        });
    }
};


const updateTicket = async (req, res) => {
  try {
    // STEP 1: Get authenticated user and request information.
    const { user_id, organization_id } = req.user || {};
    const { ticketId } = req.params;
    const body = req.body || {};

    // STEP 2: Validate authentication and ticket ID.
    if (!user_id || !organization_id) {
      return res.status(401).json({
        success: false,
        message: "Authenticated user or organization is missing."
      });
    }

    if (!isValidUUID(ticketId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ticket ID."
      });
    }

    // STEP 3: Allow only supported fields.
    const allowedFields = [
      "title",
      "description",
      "status_id",
      "priority_id",
      "assigned_to",
      "due_date",
      "parent_ticket_id"
    ];

    const suppliedFields = Object.keys(body);

    if (
      suppliedFields.length === 0 ||
      suppliedFields.some(field => !allowedFields.includes(field))
    ) {
      return res.status(400).json({
        success: false,
        message: "Provide at least one supported field to update."
      });
    }

    // STEP 4: Retrieve the existing active ticket.
    const { data: existingTicket, error: findError } =
      await supabaseAdmin
        .from("tickets")
        .select("*")
        .eq("ticket_id", ticketId)
        .eq("organization_id", organization_id)
        .is("deleted_at", null)
        .maybeSingle();

    if (findError) throw findError;

    if (!existingTicket) {
      return res.status(404).json({
        success: false,
        message: "Ticket not found."
      });
    }

    // STEP 5: Verify that the logged-in user belongs to the project.
    if (!(await projectMemberExists(existingTicket.project_id, user_id))) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this ticket."
      });
    }

    // STEP 6: Prepare the update object.
    const updateData = {};

    // Store field changes so they can be recorded in ticket_history.
    const changes = [];

    const addChange = (field, oldValue, newValue) => {
      if (oldValue !== newValue) {
        changes.push({
          field_name: field,
          old_value: oldValue === null || oldValue === undefined
            ? null : String(oldValue),
          new_value: newValue === null || newValue === undefined
            ? null : String(newValue)
        });
      }
    };

    // STEP 7: Validate and update the title.
    if (body.title !== undefined) {
      if (typeof body.title !== "string" || !body.title.trim()) {
        return res.status(400).json({
          success: false,
          message: "Ticket title must be a non-empty string."
        });
      }

      updateData.title = body.title.trim();
      addChange("title", existingTicket.title, updateData.title);
    }

    // STEP 8: Validate and update the description.
    if (body.description !== undefined) {
      if (
        body.description !== null &&
        typeof body.description !== "string"
      ) {
        return res.status(400).json({
          success: false,
          message: "Description must be a string or null."
        });
      }

      updateData.description =
        typeof body.description === "string"
          ? body.description.trim() || null
          : null;

      addChange(
        "description",
        existingTicket.description,
        updateData.description
      );
    }

    // STEP 9: Validate and update status.
    if (body.status_id !== undefined) {
      if (
        !isValidUUID(body.status_id) ||
        !(await statusExists(body.status_id))
      ) {
        return res.status(400).json({
          success: false,
          message: "The selected status is invalid."
        });
      }

      updateData.status_id = body.status_id;
      addChange("status_id", existingTicket.status_id, body.status_id);
    }

    // STEP 10: Validate and update priority.
    if (body.priority_id !== undefined) {
      if (
        !isValidUUID(body.priority_id) ||
        !(await priorityExists(body.priority_id))
      ) {
        return res.status(400).json({
          success: false,
          message: "The selected priority is invalid."
        });
      }

      updateData.priority_id = body.priority_id;
      addChange("priority_id", existingTicket.priority_id, body.priority_id);
    }

    // STEP 11: Validate and update Task assignment.
    if (body.assigned_to !== undefined) {
      // Stories cannot be assigned to employees.
      if (
        existingTicket.ticket_type === "STORY" &&
        body.assigned_to !== null
      ) {
        return res.status(400).json({
          success: false,
          message: "A Story cannot be assigned to an employee."
        });
      }

      if (body.assigned_to !== null) {
        if (
          !isValidUUID(body.assigned_to) ||
          !(await employeeExists(body.assigned_to, organization_id))
        ) {
          return res.status(400).json({
            success: false,
            message: "The selected assignee is invalid."
          });
        }

        // Assignee must also belong to this project.
        if (
          !(await projectMemberExists(
            existingTicket.project_id,
            body.assigned_to
          ))
        ) {
          return res.status(400).json({
            success: false,
            message: "The selected assignee is not a project member."
          });
        }
      }

      updateData.assigned_to = body.assigned_to;
      addChange(
        "assigned_to",
        existingTicket.assigned_to,
        body.assigned_to
      );
    }

    // STEP 12: Validate and update the due date.
    if (body.due_date !== undefined) {
      if (
        body.due_date !== null &&
        (
          typeof body.due_date !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(body.due_date) ||
          Number.isNaN(Date.parse(`${body.due_date}T00:00:00Z`)) ||
          new Date(`${body.due_date}T00:00:00Z`)
            .toISOString().slice(0, 10) !== body.due_date
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "due_date must be a valid YYYY-MM-DD date or null."
        });
      }

      updateData.due_date = body.due_date;
      addChange("due_date", existingTicket.due_date, body.due_date);
    }

    // STEP 13: Validate parent Story changes.
    if (body.parent_ticket_id !== undefined) {
      // A Story cannot have a parent.
      if (
        existingTicket.ticket_type === "STORY" &&
        body.parent_ticket_id !== null
      ) {
        return res.status(400).json({
          success: false,
          message: "A Story cannot have a parent ticket."
        });
      }

      if (body.parent_ticket_id !== null) {
        if (
          existingTicket.ticket_type !== "TASK" ||
          !isValidUUID(body.parent_ticket_id)
        ) {
          return res.status(400).json({
            success: false,
            message: "A valid parent Story ID is required."
          });
        }

        // Find an active Story in the same organization and project.
        const { data: parentStory, error: parentError } =
          await supabaseAdmin
            .from("tickets")
            .select("ticket_id")
            .eq("ticket_id", body.parent_ticket_id)
            .eq("organization_id", organization_id)
            .eq("project_id", existingTicket.project_id)
            .eq("ticket_type", "STORY")
            .is("deleted_at", null)
            .maybeSingle();

        if (parentError) throw parentError;

        if (!parentStory) {
          return res.status(400).json({
            success: false,
            message: "Parent must be an active Story in the same project."
          });
        }

        // Prevent assigning a Task to itself.
        if (body.parent_ticket_id === ticketId) {
          return res.status(400).json({
            success: false,
            message: "A ticket cannot be its own parent."
          });
        }
      }

      // null detaches the Task from its current Story.
      updateData.parent_ticket_id = body.parent_ticket_id;

      addChange(
        "parent_ticket_id",
        existingTicket.parent_ticket_id,
        body.parent_ticket_id
      );
    }

    // STEP 14: Avoid a database update when nothing actually changed.
    if (changes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No changes detected."
      });
    }

    // STEP 15: Update the ticket.
    // The database trigger also maintains updated_at.
    const { data: updatedTicket, error: updateError } =
      await supabaseAdmin
        .from("tickets")
        .update(updateData)
        .eq("ticket_id", ticketId)
        .eq("organization_id", organization_id)
        .is("deleted_at", null)
        .select()
        .maybeSingle();

    if (updateError) throw updateError;

    if (!updatedTicket) {
      return res.status(404).json({
        success: false,
        message: "Ticket not found or no longer available."
      });
    }

    // STEP 16: Record field changes in ticket_history.
    const historyRecords = changes.map(change => ({
      ticket_id: ticketId,
      user_id,
      field_name: change.field_name,
      old_value: change.old_value,
      new_value: change.new_value
    }));

    const { error: historyError } = await supabaseAdmin
      .from("ticket_history")
      .insert(historyRecords);

    const warnings = [];

    if (historyError) {
      console.error("Ticket history error:", historyError.message);
      warnings.push("Ticket updated, but history could not be saved.");
    }

    // STEP 17: Create human-readable activity records.
    const activityTypeMap = {
      title: "TITLE_CHANGED",
      description: "DESCRIPTION_CHANGED",
      status_id: "STATUS_CHANGED",
      priority_id: "PRIORITY_CHANGED",
      assigned_to: "TICKET_ASSIGNED",
      due_date: "DUE_DATE_CHANGED",
      parent_ticket_id: "PARENT_CHANGED"
    };

    const activityRecords = changes.map(change => ({
      ticket_id: ticketId,
      organization_id,
      user_id,
      activity_type: activityTypeMap[change.field_name],
      description: `Updated ${change.field_name.replaceAll("_", " ")} of ticket "${updatedTicket.title}".`,
      metadata: {
        field_name: change.field_name,
        old_value: change.old_value,
        new_value: change.new_value
      }
    }));

    const { error: activityError } = await supabaseAdmin
      .from("ticket_activities")
      .insert(activityRecords);

    if (activityError) {
      console.error("Ticket activity error:", activityError.message);
      warnings.push("Ticket updated, but activity records could not be saved.");
    }

    // STEP 18: Notify the new assignee when assignment changes.
    if (
      updatedTicket.assigned_to &&
      updatedTicket.assigned_to !== existingTicket.assigned_to
    ) {
      try {
        const result = await createNotifications({
          organizationId: organization_id,
          senderId: user_id,
          recipientIds: [updatedTicket.assigned_to],
          type: "TICKET_ASSIGNED",
          title: "New ticket assigned",
          message: `You have been assigned the ticket: ${updatedTicket.title}.`,
          referenceType: "TICKET",
          referenceId: updatedTicket.ticket_id
        });

        if (!result.success) {
          warnings.push("Ticket updated, but assignment notification failed.");
        }
      } catch (notificationError) {
        console.error("Assignment notification error:", notificationError);
        warnings.push("Ticket updated, but assignment notification failed.");
      }
    }

    // STEP 19: Notify the assignee when status changes.
    if (
      updatedTicket.status_id !== existingTicket.status_id &&
      updatedTicket.assigned_to
    ) {
      try {
        const result = await createNotifications({
          organizationId: organization_id,
          senderId: user_id,
          recipientIds: [updatedTicket.assigned_to],
          type: "TICKET_STATUS_CHANGED",
          title: "Ticket status changed",
          message: `The status of ticket "${updatedTicket.title}" has been changed.`,
          referenceType: "TICKET",
          referenceId: updatedTicket.ticket_id
        });

        if (!result.success) {
          warnings.push("Ticket updated, but status notification failed.");
        }
      } catch (notificationError) {
        console.error("Status notification error:", notificationError);
        warnings.push("Ticket updated, but status notification failed.");
      }
    }

    // STEP 20: Notify the assignee when priority changes.
    if (
      updatedTicket.priority_id !== existingTicket.priority_id &&
      updatedTicket.assigned_to
    ) {
      try {
        const result = await createNotifications({
          organizationId: organization_id,
          senderId: user_id,
          recipientIds: [updatedTicket.assigned_to],
          type: "TICKET_PRIORITY_CHANGED",
          title: "Ticket priority changed",
          message: `The priority of ticket "${updatedTicket.title}" has been changed.`,
          referenceType: "TICKET",
          referenceId: updatedTicket.ticket_id
        });

        if (!result.success) {
          warnings.push("Ticket updated, but priority notification failed.");
        }
      } catch (notificationError) {
        console.error("Priority notification error:", notificationError);
        warnings.push("Ticket updated, but priority notification failed.");
      }
    }

    // STEP 21: Return the updated ticket.
    return res.status(200).json({
      success: true,
      message: "Ticket updated successfully.",
      data: updatedTicket,
      ...(warnings.length > 0 && { warnings })
    });

  } catch (error) {
    console.error("Unexpected update ticket error:", error);

    return res.status(500).json({
      success: false,
      message: "An unexpected error occurred while updating the ticket."
    });
  }
};


// DELETE TICKET (SOFT DELETE)
// Marks a ticket as deleted without permanently removing its database record.
const deleteTicket = async (req, res) => {
  try {
    // STEP 1: Get authenticated user and ticket ID.
    const { user_id, organization_id } = req.user || {};
    const { ticketId } = req.params;

    if (!user_id || !organization_id) {
      return res.status(401).json({
        success: false,
        message: "Authenticated user or organization is missing."
      });
    }

    if (!isValidUUID(ticketId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid ticket ID."
      });
    }

    // STEP 2: Find the active ticket in the user's organization.
    const { data: ticket, error: ticketError } = await supabaseAdmin
      .from("tickets")
      .select("ticket_id, title, ticket_type, project_id")
      .eq("ticket_id", ticketId)
      .eq("organization_id", organization_id)
      .is("deleted_at", null)
      .maybeSingle();

    if (ticketError) throw ticketError;

    if (!ticket) {
      return res.status(404).json({
        success: false,
        message: "Ticket not found."
      });
    }

    // STEP 3: Verify that the user belongs to this project.
    if (!(await projectMemberExists(ticket.project_id, user_id))) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to this ticket."
      });
    }

    // STEP 4: If this is a Story, check whether it has active child Tasks.
    // A Story cannot be deleted while active Tasks are attached to it.
    if (ticket.ticket_type === "STORY") {
      const { count, error: childTaskError } = await supabaseAdmin
        .from("tickets")
        .select("ticket_id", { count: "exact", head: true })
        .eq("parent_ticket_id", ticketId)
        .eq("organization_id", organization_id)
        .eq("ticket_type", "TASK")
        .is("deleted_at", null);

      if (childTaskError) throw childTaskError;

      if (count > 0) {
        return res.status(400).json({
          success: false,
          message: "This Story cannot be deleted because it has active child Tasks. Detach or delete the child Tasks first."
        });
      }
    }

    // STEP 5: Soft-delete the ticket.
    // The ticket remains in the database with a deletion timestamp.
    const deletedAt = new Date().toISOString();

    const { data: deletedTicket, error: deleteError } = await supabaseAdmin
      .from("tickets")
      .update({ deleted_at: deletedAt })
      .eq("ticket_id", ticketId)
      .eq("organization_id", organization_id)
      .is("deleted_at", null)
      .select("ticket_id, title, ticket_type, deleted_at")
      .maybeSingle();

    if (deleteError) throw deleteError;

    if (!deletedTicket) {
      return res.status(404).json({
        success: false,
        message: "Ticket was not found or has already been deleted."
      });
    }

    // STEP 6: Record the deletion in the activity timeline.
    const { error: activityError } = await supabaseAdmin
      .from("ticket_activities")
      .insert({
        ticket_id: ticketId,
        organization_id,
        user_id,
        activity_type: "TICKET_DELETED",
        description: `Deleted ticket "${ticket.title}".`,
        metadata: {
          ticket_type: ticket.ticket_type,
          deleted_at: deletedAt
        }
      });

    // The ticket is already soft-deleted, so activity failure
    // should not make the API report that deletion itself failed.
    const warnings = [];

    if (activityError) {
      console.error("Ticket deletion activity error:", activityError);
      warnings.push("Ticket deleted, but the activity record could not be saved.");
    }

    // STEP 7: Return the deletion result.
    return res.status(200).json({
      success: true,
      message: "Ticket deleted successfully.",
      data: deletedTicket,
      ...(warnings.length > 0 && { warnings })
    });

  } catch (error) {
    console.error("Unexpected delete ticket error:", error);

    return res.status(500).json({
      success: false,
      message: "An unexpected error occurred while deleting the ticket."
    });
  }
};

// UPDATE TICKET STATUS
// This API is used by the Kanban board's drag-and-drop feature.
// It updates only the status_id of a ticket.
const updateTicketStatus = async (req, res) => {
    try {
        // STEP 1: Get the authenticated user's information.
        const { user_id, organization_id } = req.user;

        // Get ticket ID from URL and new status ID from request body.
        const { ticketId } = req.params;
        const { status_id } = req.body;

        // STEP 2: Validate the ticket ID.
        if (!isValidUUID(ticketId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ticket ID."
            });
        }

        // STEP 3: Validate the new status ID.
        if (!isValidUUID(status_id)) {
            return res.status(400).json({
                success: false,
                message: "A valid status ID is required."
            });
        }

        // STEP 4: Check whether the requested status exists.
        const validStatus = await statusExists(status_id);

        if (!validStatus) {
            return res.status(404).json({
                success: false,
                message: "Selected status does not exist."
            });
        }

        // STEP 5: Fetch the active ticket within the user's organization.
        const { data: existingTicket, error: ticketError } =
            await supabaseAdmin
                .from("tickets")
                .select("*")
                .eq("ticket_id", ticketId)
                .eq("organization_id", organization_id)
                .is("deleted_at", null)
                .maybeSingle();

        if (ticketError) throw ticketError;

        if (!existingTicket) {
            return res.status(404).json({
                success: false,
                message: "Ticket not found."
            });
        }

        // STEP 6: Verify that the user belongs to the ticket's project.
        const isProjectMember = await projectMemberExists(
            existingTicket.project_id,
            user_id
        );

        if (!isProjectMember) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this project."
            });
        }

        // STEP 7: Avoid an unnecessary database update if status is unchanged.
        if (existingTicket.status_id === status_id) {
            return res.status(200).json({
                success: true,
                message: "Ticket is already in the selected status.",
                data: existingTicket
            });
        }

        // STEP 8: Update only the status_id column.
        const { data: updatedTicket, error: updateError } =
            await supabaseAdmin
                .from("tickets")
                .update({
                    status_id: status_id
                })
                .eq("ticket_id", ticketId)
                .eq("organization_id", organization_id)
                .is("deleted_at", null)
                .select()
                .single();

        if (updateError) throw updateError;

        // STEP 9: Record the status change in ticket_history.
        const { error: historyError } = await supabaseAdmin
            .from("ticket_history")
            .insert({
                ticket_id: ticketId,
                user_id: user_id,
                field_name: "status_id",
                old_value: existingTicket.status_id,
                new_value: status_id
            });

        // Keep the successful status update even if history logging fails.
        const warnings = [];

        if (historyError) {
            console.error("Ticket history error:", historyError.message);
            warnings.push("Status updated, but history could not be recorded.");
        }

        // STEP 10: Record the change in the ticket activity timeline.
        const { error: activityError } = await supabaseAdmin
            .from("ticket_activities")
            .insert({
                ticket_id: ticketId,
                organization_id: organization_id,
                user_id: user_id,
                activity_type: "STATUS_CHANGED",
                description: "Ticket status was changed.",
                metadata: {
                    old_status_id: existingTicket.status_id,
                    new_status_id: status_id
                }
            });

        if (activityError) {
            console.error("Ticket activity error:", activityError.message);
            warnings.push("Status updated, but activity could not be recorded.");
        }

        // STEP 11: Notify the assigned employee about the status change.
        if (existingTicket.assigned_to) {
            try {
                await createNotifications({
                    organization_id: organization_id,
                    sender_id: user_id,
                    recipient_ids: [existingTicket.assigned_to],
                    type: "TICKET_STATUS_CHANGED",
                    title: "Ticket Status Updated",
                    message: `The status of ticket "${existingTicket.title}" has been changed.`,
                    reference_type: "TICKET",
                    reference_id: ticketId
                });
            } catch (notificationError) {
                console.error(
                    "Status notification error:",
                    notificationError.message
                );

                warnings.push(
                    "Status updated, but notification could not be sent."
                );
            }
        }

        // STEP 12: Return the updated ticket.
        return res.status(200).json({
            success: true,
            message: "Ticket status updated successfully.",
            warnings: warnings.length > 0 ? warnings : undefined,
            data: updatedTicket
        });

    } catch (error) {
        console.error("Update Ticket Status Error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error while updating ticket status.",
            error: error.message
        });
    }
};

module.exports = {
  createTicket,
  getTickets,
  getTicketById,
  updateTicket,
  deleteTicket,
  updateTicketStatus
};
