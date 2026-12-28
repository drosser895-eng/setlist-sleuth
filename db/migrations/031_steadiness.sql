-- How strongly this round's timing alone hints at a machine (below 0: not at all). A little in every round adds up.
alter table rounds add column steadiness real;
