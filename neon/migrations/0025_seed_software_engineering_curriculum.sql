-- Replace the Software Engineering degree requirements with the new
-- year-by-year curriculum (seeded from the approved curriculum sheet).
-- Optional internships with no credit value are omitted because credits
-- must be greater than zero.

begin;

delete from public.degree_requirements
where program = 'Software Engineering';

insert into public.degree_requirements (program, course_code, course_name, credits, required, year_level)
values
  -- Year 1
  ('Software Engineering', 'Y1-01', 'English I : Academic Reading and Writing', 3, true, 1),
  ('Software Engineering', 'Y1-02', 'Mathematics I: Calculus for Engineers', 3, true, 1),
  ('Software Engineering', 'Y1-03', 'Introduction to information technology', 3, true, 1),
  ('Software Engineering', 'Y1-04', 'Japanese values, culture & etiquette', 3, true, 1),
  ('Software Engineering', 'Y1-05', 'Intercultural studies & history of South East Asia', 3, true, 1),
  ('Software Engineering', 'Y1-06', 'Business, society & ethics', 3, true, 1),
  ('Software Engineering', 'Y1-07', 'Psychology & behavioural science', 3, true, 1),
  ('Software Engineering', 'Y1-08', 'Programming in Python', 3, true, 1),
  ('Software Engineering', 'Y1-09', 'Data Structures and Algorithms with Python', 3, true, 1),
  ('Software Engineering', 'Y1-10', 'Database Management System', 3, true, 1),
  ('Software Engineering', 'Y1-11', 'Engineering Physics for AI Applications', 3, true, 1),
  ('Software Engineering', 'Y1-12', 'Internship: Professional Development I', 2, true, 1),
  ('Software Engineering', 'Y1-13', 'Internship: Community Service I', 1, true, 1),
  ('Software Engineering', 'Y1-14', 'Management: Global Business Leadership, Management, and International Relation', 3, true, 1),
  ('Software Engineering', 'Y1-15', 'Japanese Language', 3, true, 1),
  ('Software Engineering', 'Y1-16', 'English II: Technical Writing', 2, true, 1),
  ('Software Engineering', 'Y1-17', 'Digital Literacy II: Technology Trends, Issues, and Challenges in the Digital Age', 2, true, 1),
  ('Software Engineering', 'Y1-18', 'Humanities and Technology', 3, true, 1),
  ('Software Engineering', 'Y1-19', 'Introduction to Accounting and Financial Management', 2, true, 1),
  ('Software Engineering', 'Y1-20', 'Java with Functional Programming', 3, true, 1),
  ('Software Engineering', 'Y1-21', 'Full Stack Development', 3, true, 1),
  ('Software Engineering', 'Y1-22', 'Computer Networks', 3, true, 1),
  ('Software Engineering', 'Y1-23', 'Mathematics II: Linear Algebra', 3, true, 1),
  ('Software Engineering', 'Y1-24', 'Advanced Physics & Scientific Computing for AI', 3, true, 1),
  ('Software Engineering', 'Y1-25', 'Introduction to Data Science and Management', 3, true, 1),
  ('Software Engineering', 'Y1-26', 'AI Foundations with Python', 3, true, 1),
  ('Software Engineering', 'Y1-27', 'Internship: Professional Development II', 2, true, 1),
  ('Software Engineering', 'Y1-28', 'Internship: Community Service II', 1, true, 1),

  -- Year 2
  ('Software Engineering', 'Y2-01', 'Machine Learning with Python', 3, true, 2),
  ('Software Engineering', 'Y2-02', 'Generative AI Fundamentals', 3, true, 2),
  ('Software Engineering', 'Y2-03', 'Software Engineering', 3, true, 2),
  ('Software Engineering', 'Y2-04', 'Mathematics III: Probability & Statistics', 3, true, 2),
  ('Software Engineering', 'Y2-05', 'Cryptography & Network Security', 3, true, 2),
  ('Software Engineering', 'Y2-06', 'Research Methodology', 2, true, 2),
  ('Software Engineering', 'Y2-07', 'Project Management', 1, true, 2),
  ('Software Engineering', 'Y2-08', 'Data Modeling and Analytics', 3, true, 2),
  ('Software Engineering', 'Y2-09', 'Deep Learning & Generative Models', 3, true, 2),
  ('Software Engineering', 'Y2-10', 'Big Data & AI Data Engineering', 3, true, 2),
  ('Software Engineering', 'Y2-11', 'Mathematics I: Discrete Mathematics', 3, true, 2),
  ('Software Engineering', 'Y2-12', 'Internet of Things', 3, true, 2),
  ('Software Engineering', 'Y2-13', 'Smartphone Application Development', 3, true, 2),
  ('Software Engineering', 'Y2-14', 'Computer Vision for AI Applications', 3, true, 2),
  ('Software Engineering', 'Y2-15', 'System Analysis and Design', 3, true, 2),
  ('Software Engineering', 'Y2-16', 'Introduction to Sustainable Development Goals (SDGs)', 2, true, 2),
  ('Software Engineering', 'Y2-17', 'Data Visualization and Communication', 3, true, 2),
  ('Software Engineering', 'Y2-18', 'Internship: Professional Development IV', 3, true, 2),

  -- Year 3
  ('Software Engineering', 'Y3-01', 'Mathematics V: Numerical Methods & Optimization', 3, true, 3),
  ('Software Engineering', 'Y3-02', 'Natural Language Processing', 3, true, 3),
  ('Software Engineering', 'Y3-03', 'Cloud Computing for AI', 3, true, 3),
  ('Software Engineering', 'Y3-04', 'Applied MLOps: From Development to Deployment', 3, true, 3),
  ('Software Engineering', 'Y3-05', 'Product Development', 3, true, 3),
  ('Software Engineering', 'Y3-06', 'Data Analysis for Decision-Making', 3, true, 3),
  ('Software Engineering', 'Y3-07', 'Internship: Professional Development V', 3, true, 3),
  ('Software Engineering', 'Y3-08', 'Mathematics VI : Advance Probability & Information Theory', 3, true, 3),
  ('Software Engineering', 'Y3-09', 'AI for Creativity & Productivity', 3, true, 3),
  ('Software Engineering', 'Y3-10', 'Responsible & Ethical AI', 3, true, 3),
  ('Software Engineering', 'Y3-11', 'Introduction to Edge AI & Federated Learning', 3, true, 3),
  ('Software Engineering', 'Y3-12', 'Finance for Engineers', 3, true, 3),
  ('Software Engineering', 'Y3-13', 'Internship: Professional Development VI', 3, true, 3),

  -- Year 4
  ('Software Engineering', 'Y4-01', 'Internship: Professional Development VII', 7, true, 4),
  ('Software Engineering', 'Y4-02', 'Graduation Project Report', 10, true, 4)

on conflict (program, course_code) do nothing;

commit;
