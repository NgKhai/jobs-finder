INSERT INTO demo_jobs (id,title,company,location,score,skills,summary) VALUES
('demo-01','Junior Backend Engineer','Orbit Labs','HCMC',92,'["Node.js","PostgreSQL","REST"]','Build APIs for a logistics platform.'),
('demo-02','Software Engineer','Forma Studio','Remote',86,'["TypeScript","React","SQL"]','Develop tools for design teams.'),
('demo-03','Fullstack Developer','Northwind','HCMC',78,'["React","Node.js","Docker"]','Ship features for inventory teams.'),
('demo-04','Mobile Developer','Kite Works','Remote',74,'["Flutter","Dart","Firebase"]','Create mobile workflows for field teams.'),
('demo-05','Backend Intern','Layer Systems','HCMC',68,'["Java","Spring","SQL"]','Assist the billing platform team.')
ON CONFLICT(id) DO UPDATE SET title=excluded.title, company=excluded.company, location=excluded.location, score=excluded.score, skills=excluded.skills, summary=excluded.summary;
