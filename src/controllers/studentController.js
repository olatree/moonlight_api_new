// server/controllers/studentController.js
const { StatusCodes } = require("http-status-codes");
const jwt = require("jsonwebtoken");
const cloudinary = require("cloudinary").v2;

const Student = require("../models/Student");
const Enrollment = require("../models/Enrollment");
const Class = require("../models/Class");
const asyncHandler = require("../middleware/asyncHandler");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const isProduction = process.env.NODE_ENV === "production";

const studentCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "None",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const clearStudentCookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "None",
};

// const sanitizeStudent = (student) => ({
//   id: student._id,
//   name: student.name,
//   admissionNumber: student.admissionNumber,
//   image: student.image,
//   gender: student.gender,
//   dateOfBirth: student.dateOfBirth,
//   parentContact: student.parentContact,
//   blocked: student.blocked,
//   archived: student.archived,
//   createdAt: student.createdAt,
//   updatedAt: student.updatedAt,
// });

const sanitizeStudent = (student) => ({
  id: student._id,
  name: student.name,
  admissionNumber: student.admissionNumber,
  image: student.image,
  gender: student.gender,
  dateOfBirth: student.dateOfBirth,
  parentContact: student.parentContact,
  blocked: student.blocked,
  archived: student.archived,
  status: student.status,
  graduatedAt: student.graduatedAt,
  graduatedSessionId: student.graduatedSessionId,
  createdAt: student.createdAt,
  updatedAt: student.updatedAt,
});

const uploadToCloudinary = async (fileBuffer, folder = "students") => {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: `school-app/${folder}`,
          resource_type: "image",
        },
        (error, result) => {
          if (error) return reject(error);

          resolve({
            url: result.secure_url,
            publicId: result.public_id,
          });
        },
      )
      .end(fileBuffer);
  });
};

const extractCloudinaryPublicId = (imageUrl) => {
  if (!imageUrl) return null;

  try {
    const parts = imageUrl.split("/");
    const uploadIndex = parts.findIndex((part) => part === "upload");

    if (uploadIndex === -1) return null;

    const publicIdParts = parts.slice(uploadIndex + 1);

    if (publicIdParts[0]?.startsWith("v")) {
      publicIdParts.shift();
    }

    const publicIdWithExtension = publicIdParts.join("/");
    return publicIdWithExtension.replace(/\.[^/.]+$/, "");
  } catch {
    return null;
  }
};

const deleteCloudinaryImage = async (imageUrl) => {
  const publicId = extractCloudinaryPublicId(imageUrl);

  if (!publicId) return;

  try {
    await cloudinary.uploader.destroy(publicId, {
      invalidate: true,
    });
  } catch (error) {
    console.warn("Failed to delete Cloudinary image:", error.message);
  }
};

const getDefaultStudentPassword = (name) => {
  return name.trim().split(/\s+/)[0].toLowerCase();
};

// Register Student
exports.registerStudent = asyncHandler(async (req, res) => {
  const {
    name,
    dateOfBirth,
    gender,
    parentContact,
    classId,
    armId,
    sessionId,
    termId,
    studentCategory,
  } = req.body;

  if (
    !name ||
    !dateOfBirth ||
    !gender ||
    !parentContact ||
    !classId ||
    !armId ||
    !sessionId
  ) {
    res.status(StatusCodes.BAD_REQUEST);
    throw new Error(
      "Name, date of birth, gender, parent contact, class, arm, and session are required",
    );
  }

  let imageUrl = null;

  if (req.file) {
    const uploaded = await uploadToCloudinary(
      req.file.buffer,
      "students/pictures",
    );
    imageUrl = uploaded.url;
  }

  const defaultPassword = getDefaultStudentPassword(name);

  const student = await Student.create({
    name: name.trim(),
    dateOfBirth: new Date(dateOfBirth),
    gender,
    parentContact: parentContact.trim(),
    image: imageUrl,
    password: defaultPassword,
  });

  const enrollmentPayload = {
    studentId: student._id,
    classId,
    armId,
    sessionId,
    studentCategory: studentCategory || "returning",
  };

  if (termId) {
    enrollmentPayload.termId = termId;
  }

  const enrollment = await Enrollment.create(enrollmentPayload);

  res.status(StatusCodes.CREATED).json({
    success: true,
    message: "Student registered and enrolled successfully",
    data: {
      student: sanitizeStudent(student),
      enrollment,
      loginCredentials: {
        admissionNumber: student.admissionNumber,
        password: defaultPassword,
      },
    },
  });
});

// // Get Students
// exports.getStudents = asyncHandler(async (req, res) => {
//   const {
//     sessionId,
//     classId,
//     armId,
//     studentId,
//     includeGraduated,
//   } = req.query;

//   const filter = {};

//   if (sessionId) filter.sessionId = sessionId;
//   if (classId) filter.classId = classId;
//   if (armId) filter.armId = armId;
//   if (studentId) filter.studentId = studentId;

//   const studentMatch = {
//     archived: false,
//   };

//   if (includeGraduated !== "true") {
//     studentMatch.status = { $ne: "graduated" };
//   }

//   const enrollments = await Enrollment.find(filter)
//     .populate({
//       path: "studentId",
//       match: studentMatch,
//       select:
//         "name image admissionNumber dateOfBirth gender parentContact blocked archived status graduatedAt graduatedSessionId",
//     })
//     .populate("classId", "name")
//     .populate("armId", "name")
//     .populate("sessionId", "name")
//     .lean();

//   const filteredEnrollments = enrollments.filter(
//     (enrollment) => enrollment.studentId
//   );

//   res.status(StatusCodes.OK).json({
//     success: true,
//     count: filteredEnrollments.length,
//     data: filteredEnrollments,
//   });
// });

// exports.getStudents = asyncHandler(async (req, res) => {
//   const { sessionId, classId, armId, studentId, studentStatus } = req.query;

//   const filter = {};

//   if (sessionId) filter.sessionId = sessionId;
//   if (classId) filter.classId = classId;
//   if (armId) filter.armId = armId;
//   if (studentId) filter.studentId = studentId;

//   const studentMatch = {};

//   if (studentStatus === "graduated") {
//     studentMatch.status = "graduated";
//     studentMatch.archived = false;
//   } else if (studentStatus === "archived") {
//     studentMatch.archived = true;
//   } else {
//     studentMatch.archived = false;
//     studentMatch.status = { $ne: "graduated" };
//   }

//   const enrollments = await Enrollment.find(filter)
//     .populate({
//       path: "studentId",
//       match: studentMatch,
//       select:
//         "name image admissionNumber dateOfBirth gender parentContact blocked archived status graduatedAt graduatedSessionId",
//     })
//     .populate("classId", "name")
//     .populate("armId", "name")
//     .populate("sessionId", "name")
//     .lean();

//   const filteredEnrollments = enrollments.filter((en) => en.studentId);

//   res.status(StatusCodes.OK).json({
//     success: true,
//     count: filteredEnrollments.length,
//     data: filteredEnrollments,
//   });
// });

// Get Students
exports.getStudents = asyncHandler(async (req, res) => {
  const {
    sessionId,
    classId,
    armId,
    studentId,
    studentStatus = "active",
  } = req.query;

  const enrollmentFilter = {};

  if (sessionId) enrollmentFilter.sessionId = sessionId;
  if (classId) enrollmentFilter.classId = classId;
  if (armId) enrollmentFilter.armId = armId;
  if (studentId) enrollmentFilter.studentId = studentId;

  const studentMatch = {};

  // if (studentStatus === "graduated") {
  //   studentMatch.status = "graduated";
  //   studentMatch.archived = { $ne: true };
  // } else if (studentStatus === "archived") {
  //   studentMatch.archived = true;
  // } else {
  //   studentMatch.archived = { $ne: true };
  //   studentMatch.status = { $ne: "graduated" };
  // }

  switch (studentStatus) {
    case "graduated":
      studentMatch.status = "graduated";
      studentMatch.archived = { $ne: true };
      break;

    case "archived":
      studentMatch.archived = true;
      break;

    case "all":
      studentMatch.archived = { $ne: true };
      break;

    default:
      studentMatch.archived = { $ne: true };
      studentMatch.status = { $ne: "graduated" };
  }

  const enrollments = await Enrollment.find(enrollmentFilter)
    .populate({
      path: "studentId",
      match: studentMatch,
      select:
        "name image admissionNumber dateOfBirth gender parentContact blocked archived status graduatedAt graduatedSessionId",
    })
    .populate("classId", "name")
    .populate("armId", "name")
    .populate("sessionId", "name")
    .sort({ createdAt: -1 })
    .lean();

  const filteredEnrollments = enrollments.filter(
    (enrollment) => enrollment.studentId,
  );

  res.status(StatusCodes.OK).json({
    success: true,
    count: filteredEnrollments.length,
    data: filteredEnrollments,
  });
});

// Count Students
exports.getCount = asyncHandler(async (req, res) => {
  const { classId, armId, sessionId, termId } = req.query;

  if (!classId || !armId || !sessionId) {
    res.status(StatusCodes.BAD_REQUEST);
    throw new Error("classId, armId, and sessionId are required");
  }

  const filter = {
    classId,
    armId,
    sessionId,
  };

  if (termId) {
    filter.termId = termId;
  }

  const count = await Enrollment.countDocuments(filter);

  res.status(StatusCodes.OK).json({
    success: true,
    count,
  });
});

// Block Student
exports.blockStudent = asyncHandler(async (req, res) => {
  const { studentId } = req.params;

  const student = await Student.findByIdAndUpdate(
    studentId,
    { blocked: true },
    { new: true, runValidators: true },
  );

  if (!student) {
    res.status(StatusCodes.NOT_FOUND);
    throw new Error("Student not found");
  }

  res.status(StatusCodes.OK).json({
    success: true,
    message: "Student blocked successfully",
    data: sanitizeStudent(student),
  });
});

// Unblock Student
exports.unblockStudent = asyncHandler(async (req, res) => {
  const { studentId } = req.params;

  const student = await Student.findByIdAndUpdate(
    studentId,
    { blocked: false },
    { new: true, runValidators: true },
  );

  if (!student) {
    res.status(StatusCodes.NOT_FOUND);
    throw new Error("Student not found");
  }

  res.status(StatusCodes.OK).json({
    success: true,
    message: "Student unblocked successfully",
    data: sanitizeStudent(student),
  });
});

// Update Student
// exports.updateStudent = asyncHandler(async (req, res) => {
//   const { studentId } = req.params;

//   const student = await Student.findById(studentId).select("+password");

//   if (!student) {
//     res.status(StatusCodes.NOT_FOUND);
//     throw new Error("Student not found");
//   }

//   if (req.file) {
//     const uploaded = await uploadToCloudinary(
//       req.file.buffer,
//       "students/pictures"
//     );

//     await deleteCloudinaryImage(student.image);

//     student.image = uploaded.url;
//   }

//   const allowedStudentFields = [
//     "name",
//     "dateOfBirth",
//     "gender",
//     "parentContact",
//   ];

//   allowedStudentFields.forEach((field) => {
//     if (
//       req.body[field] !== undefined &&
//       req.body[field] !== "" &&
//       req.body[field] !== null
//     ) {
//       student[field] =
//         field === "name" || field === "parentContact"
//           ? req.body[field].trim()
//           : req.body[field];
//     }
//   });

//   if (req.body.newPassword) {
//     const { newPassword, confirmPassword } = req.body;

//     if (newPassword !== confirmPassword) {
//       res.status(StatusCodes.BAD_REQUEST);
//       throw new Error("Passwords do not match");
//     }

//     if (newPassword.length < 6) {
//       res.status(StatusCodes.BAD_REQUEST);
//       throw new Error("Password must be at least 6 characters");
//     }

//     student.password = newPassword;
//   }

//   await student.save();

//   const enrollmentUpdates = {};

//   if (req.body.classId) enrollmentUpdates.classId = req.body.classId;
//   if (req.body.armId) enrollmentUpdates.armId = req.body.armId;
//   if (req.body.sessionId) enrollmentUpdates.sessionId = req.body.sessionId;
//   if (req.body.termId) enrollmentUpdates.termId = req.body.termId;
//   if (req.body.studentCategory) {
//         enrollmentUpdates.studentCategory = req.body.studentCategory;
//       }

//   if (Object.keys(enrollmentUpdates).length > 0) {
//     await Enrollment.findOneAndUpdate(
//       { studentId: student._id },
//       enrollmentUpdates,
//       {
//         new: true,
//         runValidators: true,
//       }
//     );
//   }

//   const updatedEnrollment = await Enrollment.findOne({ studentId: student._id })
//     .populate("studentId", "name image admissionNumber dateOfBirth gender parentContact blocked archived")
//     .populate("classId", "name")
//     .populate("armId", "name")
//     .populate("sessionId", "name")
//     .lean();

//   res.status(StatusCodes.OK).json({
//     success: true,
//     message: "Student updated successfully",
//     data: updatedEnrollment,
//   });
// });

// Update Student
exports.updateStudent = asyncHandler(async (req, res) => {
  const { studentId } = req.params;

  const student = await Student.findById(studentId).select("+password");

  if (!student) {
    res.status(StatusCodes.NOT_FOUND);
    throw new Error("Student not found");
  }

  // ---- Validate password BEFORE touching anything (so a bad request saves nothing)
  if (req.body.newPassword) {
    const { newPassword, confirmPassword } = req.body;

    if (newPassword !== confirmPassword) {
      res.status(StatusCodes.BAD_REQUEST);
      throw new Error("Passwords do not match");
    }

    if (newPassword.length < 6) {
      res.status(StatusCodes.BAD_REQUEST);
      throw new Error("Password must be at least 6 characters");
    }
  }

  // ---- Resolve which enrollment is being edited
  // sessionId is the IDENTIFIER of the enrollment, not a value to overwrite.
  const { sessionId, classId, armId, termId, studentCategory } = req.body;

  const enrollmentUpdates = {};
  if (classId) enrollmentUpdates.classId = classId;
  if (armId) enrollmentUpdates.armId = armId;
  if (termId) enrollmentUpdates.termId = termId;
  if (studentCategory) enrollmentUpdates.studentCategory = studentCategory;

  const hasEnrollmentUpdates = Object.keys(enrollmentUpdates).length > 0;

  let enrollment = null;

  if (sessionId) {
    enrollment = await Enrollment.findOne({
      studentId: student._id,
      sessionId,
    });
  } else {
    // Fallback: the student's most recent enrollment
    enrollment = await Enrollment.findOne({ studentId: student._id }).sort({
      createdAt: -1,
    });
  }

  // Creating a brand-new enrollment needs the full set of fields.
  // Validate now so we don't save the student and then fail.
  if (hasEnrollmentUpdates && !enrollment) {
    if (!sessionId || !classId || !armId) {
      res.status(StatusCodes.BAD_REQUEST);
      throw new Error(
        "classId, armId and sessionId are required to enroll the student in a new session",
      );
    }
  }

  // ---- Image upload
  if (req.file) {
    const uploaded = await uploadToCloudinary(
      req.file.buffer,
      "students/pictures",
    );

    await deleteCloudinaryImage(student.image);

    student.image = uploaded.url;
  }

  // ---- Student fields
  const allowedStudentFields = [
    "name",
    "dateOfBirth",
    "gender",
    "parentContact",
  ];

  allowedStudentFields.forEach((field) => {
    if (
      req.body[field] !== undefined &&
      req.body[field] !== "" &&
      req.body[field] !== null
    ) {
      student[field] =
        field === "name" || field === "parentContact"
          ? req.body[field].trim()
          : req.body[field];
    }
  });

  if (req.body.newPassword) {
    student.password = req.body.newPassword;
  }

  await student.save();

  // ---- Enrollment update / create
  if (hasEnrollmentUpdates) {
    if (enrollment) {
      Object.assign(enrollment, enrollmentUpdates);
      await enrollment.save({ validateModifiedOnly: true });
    } else {
      try {
        enrollment = await Enrollment.create({
          studentId: student._id,
          sessionId,
          ...enrollmentUpdates,
        });
      } catch (err) {
        // Race condition: another request created it between our check and insert
        if (err.code === 11000) {
          res.status(StatusCodes.CONFLICT);
          throw new Error("This student is already enrolled in that session.");
        }
        throw err;
      }
    }
  }

  // ---- Return the SAME enrollment we edited
  const updatedEnrollment = enrollment
    ? await Enrollment.findById(enrollment._id)
        .populate(
          "studentId",
          "name image admissionNumber dateOfBirth gender parentContact blocked archived status",
        )
        .populate("classId", "name")
        .populate("armId", "name")
        .populate("sessionId", "name")
        .lean()
    : null;

  res.status(StatusCodes.OK).json({
    success: true,
    message: "Student updated successfully",
    data: updatedEnrollment,
  });
});

// Delete Student
exports.deleteStudent = asyncHandler(async (req, res) => {
  const { studentId } = req.params;

  const student = await Student.findById(studentId);

  if (!student) {
    res.status(StatusCodes.NOT_FOUND);
    throw new Error("Student not found");
  }

  await deleteCloudinaryImage(student.image);

  await Enrollment.deleteMany({ studentId: student._id });
  await student.deleteOne();

  res.status(StatusCodes.OK).json({
    success: true,
    message: "Student and enrollments deleted successfully",
  });
});

// Login Student
exports.loginStudent = asyncHandler(async (req, res) => {
  const { admissionNumber, password } = req.body;

  if (!admissionNumber || !password) {
    res.status(StatusCodes.BAD_REQUEST);
    throw new Error("Admission number and password are required");
  }

  const student = await Student.findOne({
    admissionNumber: admissionNumber.trim(),
    archived: false,
  }).select("+password");

  if (!student) {
    res.status(StatusCodes.UNAUTHORIZED);
    throw new Error("Invalid admission number or password");
  }

  if (student.blocked) {
    res.status(StatusCodes.FORBIDDEN);
    throw new Error("Your account is blocked. Please contact the school.");
  }

  const isMatch = await student.matchPassword(password);

  if (!isMatch) {
    res.status(StatusCodes.UNAUTHORIZED);
    throw new Error("Invalid admission number or password");
  }

  const studentToken = jwt.sign(
    {
      id: student._id,
      admissionNumber: student.admissionNumber,
      type: "student",
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );

  res.cookie("studentToken", studentToken, studentCookieOptions);

  res.status(StatusCodes.OK).json({
    success: true,
    message: "Login successful",
    token: studentToken,
    studentToken,
    data: sanitizeStudent(student),
  });
});

// // Current Logged-in Student
// exports.getMe = asyncHandler(async (req, res) => {
//   res.status(StatusCodes.OK).json({
//     success: true,
//     data: sanitizeStudent(req.student),
//   });
// });

exports.getMe = asyncHandler(async (req, res) => {
  const student = sanitizeStudent(req.student);

  const enrollmentDoc = await Enrollment.findOne({ studentId: req.student._id })
    .sort({ createdAt: -1 })
    .populate("classId", "name")
    .populate("armId", "name")
    .populate("academicUnitId", "name")
    .populate("sessionId", "name")
    .populate("termId", "name")
    .lean();

  const enrollment = enrollmentDoc
    ? { ...enrollmentDoc, studentId: { ...student, _id: student.id } }
    : null;

  res.status(StatusCodes.OK).json({
    success: true,
    data: { ...student, enrollment },
  });
});

exports.getMyClassSize = asyncHandler(async (req, res) => {
  const { sessionId } = req.query;

  const mine = await Enrollment.findOne({
    studentId: req.student._id,
    sessionId,
  });

  if (!mine) return res.json({ success: true, data: { classSize: 0 } });

  const classSize = await Enrollment.countDocuments({
    sessionId,
    classId: mine.classId,
    armId: mine.armId,
    academicUnitId: mine.academicUnitId,
  });

  res.json({ success: true, data: { classSize } });
});

// Logout Student
exports.logoutStudent = asyncHandler(async (req, res) => {
  res.clearCookie("studentToken", clearStudentCookieOptions);

  res.status(StatusCodes.OK).json({
    success: true,
    message: "Logged out successfully",
  });
});

// studentController.js
exports.getStudentProfile = asyncHandler(async (req, res) => {
  const enrollment = await Enrollment.findOne({
    studentId: req.student._id,
  })
    .populate("classId", "name")
    .populate("armId", "name")
    .populate("sessionId", "name")
    .sort({ createdAt: -1 });

  res.status(StatusCodes.OK).json({
    success: true,
    data: {
      student: sanitizeStudent(req.student),
      enrollment,
    },
  });
});
