// p pattern, o object, e events, l level 1-3, q question, w reported by, c handler call, s spoken steps, x code, f follow-up/trap
// full:1 = x is the whole file, otherwise the page wraps x in trigger + handler
window.SCENARIOS = [
{p:'stamp',o:'Case',e:'bi',l:1,w:'TCS',q:'When a Case is created with Origin Email, set Status to New and Priority to Medium.',
 c:'setEmailDefaults(Trigger.new)',s:['Same record, so before insert','Loop, check Origin, assign the fields','No SOQL, no DML'],
 x:`public static void setEmailDefaults(List<Case> newList) {
    for (Case c : newList) {
        if (c.Origin == 'Email') {
            c.Status = 'New';
            c.Priority = 'Medium';
        }
    }
}`,f:'"Why not after insert?" Trigger.new is read-only there, so you would need a second DML on the same record.'},
{p:'stamp',o:'Lead',e:'bi',l:1,w:'Infosys',q:'When a Lead comes from Web, set Rating to Cold. Otherwise set it to Hot.',
 c:'setRating(Trigger.new)',s:['Same record, so before insert','One ternary on LeadSource'],
 x:`public static void setRating(List<Lead> newList) {
    for (Lead l : newList) {
        l.Rating = (l.LeadSource == 'Web') ? 'Cold' : 'Hot';
    }
}`,f:'Say that a before-save flow can do this with no code. Interviewers like hearing that you know when not to write a trigger.'},
{p:'stamp',o:'Account',e:'bi bu',l:1,q:'If "Same as Billing" is ticked, copy the Billing address to Shipping.',
 c:'copyAddress(Trigger.new)',s:['Same record, so before insert and before update','If the checkbox is true, assign each address part'],
 x:`public static void copyAddress(List<Account> newList) {
    for (Account a : newList) {
        if (a.Same_As_Billing__c) {
            a.ShippingStreet     = a.BillingStreet;
            a.ShippingCity       = a.BillingCity;
            a.ShippingState      = a.BillingState;
            a.ShippingPostalCode = a.BillingPostalCode;
            a.ShippingCountry    = a.BillingCountry;
        }
    }
}`,f:'BillingAddress is a compound, read-only field. You must copy each part. If State and Country picklists are on, copy the Code fields.'},
{p:'stamp',o:'Meeting__c',e:'bi bu',l:1,w:'Cognizant',q:'When a checkbox is ticked on a Meeting, change its Status to Cancelled.',
 c:'cancelMeetings(Trigger.new, Trigger.oldMap)',s:['Same record, so a before trigger','Act only when the checkbox moves from false to true'],
 x:`public static void cancelMeetings(List<Meeting__c> newList, Map<Id, Meeting__c> oldMap) {
    for (Meeting__c m : newList) {
        Boolean wasTicked = oldMap != null && oldMap.get(m.Id).Cancel__c;
        if (m.Cancel__c && !wasTicked) m.Status__c = 'Cancelled';
    }
}`,f:'Without the transition check, nobody can ever set Status to something else while the box stays ticked.'},
{p:'stamp',o:'Candidate__c',e:'bi bu',l:1,q:'Stamp Hired Date when a Candidate moves to Hired. Do not change it on later edits.',
 c:'stampHiredDate(Trigger.new, Trigger.oldMap)',s:['Same record, so a before trigger','Transition check: is Hired now, was not Hired before','oldMap is null on insert, so handle that'],
 x:`public static void stampHiredDate(List<Candidate__c> newList, Map<Id, Candidate__c> oldMap) {
    for (Candidate__c c : newList) {
        String prev = oldMap?.get(c.Id)?.Status__c;
        if (c.Status__c == 'Hired' && prev != 'Hired') {
            c.Hired_Date__c = Date.today();
        }
    }
}`,f:'The line oldMap?.get(c.Id)?.Status__c lets one method serve both insert and update. Learn it.'},
{p:'stamp',o:'Case',e:'bu',l:2,q:'Count how many times a Case has been reopened.',
 c:'countReopens(Trigger.new, Trigger.oldMap)',s:['Same record, so before update','Old status closed, new status not closed','Add one, treating null as zero','Remember Ids already counted in this transaction'],
 x:`private static Set<Id> counted = new Set<Id>();

public static void countReopens(List<Case> newList, Map<Id, Case> oldMap) {
    for (Case c : newList) {
        Boolean reopened = oldMap.get(c.Id).Status == 'Closed' && c.Status != 'Closed';
        if (reopened && counted.add(c.Id)) {
            c.Reopen_Count__c = (c.Reopen_Count__c ?? 0) + 1;
        }
    }
}`,f:'"Why does it sometimes add 2?" A workflow field update re-fires the update triggers, and Trigger.old still holds the original values, so the transition looks new again.'},
{p:'stamp',o:'Case',e:'bi',l:3,q:'Set an SLA due date from Priority, counting only business hours.',
 c:'setDueDate(Trigger.new)',s:['Same record, so before insert','Query default business hours once, outside the loop','Map Priority to hours, then BusinessHours.add in milliseconds'],
 x:`private static final Map<String, Integer> SLA_HOURS =
    new Map<String, Integer>{ 'High' => 4, 'Medium' => 8, 'Low' => 24 };

public static void setDueDate(List<Case> newList) {
    Id hoursId = [SELECT Id FROM BusinessHours WHERE IsDefault = true LIMIT 1].Id;
    for (Case c : newList) {
        Integer hrs = SLA_HOURS.get(c.Priority);
        if (hrs != null) {
            c.Due_Date__c = BusinessHours.add(hoursId, System.now(), hrs * 3600000L);
        }
    }
}`,f:'CreatedDate is null in before insert, so use System.now(). In production, keep the hours in Custom Metadata.'},
{p:'stamp',o:'Opportunity',e:'bi bu',l:2,q:'Record how many days an Opportunity spent in its previous stage.',
 c:'trackStageDays(Trigger.new, Trigger.oldMap)',s:['Same record, so a before trigger','On insert, stamp the start date','On stage change, take the difference, then reset the start date'],
 x:`public static void trackStageDays(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    for (Opportunity o : newList) {
        Opportunity prev = oldMap?.get(o.Id);
        if (prev == null) {
            o.Stage_Start__c = Date.today();
        } else if (o.StageName != prev.StageName) {
            Date started = prev.Stage_Start__c ?? prev.CreatedDate.date();
            o.Days_In_Previous_Stage__c = started.daysBetween(Date.today());
            o.Stage_Start__c = Date.today();
        }
    }
}`,f:'If they need the full history of every stage, create a child record per change instead (pattern: create related records).'},

{p:'guard',o:'Opportunity',e:'bu',l:1,q:'Stop users from editing an Opportunity after it is Closed Won.',
 c:'lockWon(Trigger.new, Trigger.oldMap)',s:['Block means addError in before update','Check the OLD stage, because the record must already be won','Let a custom permission through'],
 x:`public static void lockWon(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    if (FeatureManagement.checkPermission('Edit_Closed_Won')) return;
    for (Opportunity o : newList) {
        if (oldMap.get(o.Id).StageName == 'Closed Won') {
            o.addError('Closed Won Opportunities are locked. Contact Sales Ops.');
        }
    }
}`,f:'Checking the new stage is the classic mistake: it blocks the save that closes the deal. Variant: to lock only Close Date, compare o.CloseDate with the old value and use o.CloseDate.addError.'},
{p:'guard',o:'Opportunity',e:'bi bu',l:2,q:'Do not allow an Opportunity to be Closed Won without products.',
 c:'requireProducts(Trigger.new, Trigger.oldMap)',s:['Block, so a before trigger with addError','Only when moving into Closed Won','HasOpportunityLineItem is on the record, so no SOQL'],
 x:`public static void requireProducts(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    for (Opportunity o : newList) {
        String prev = oldMap?.get(o.Id)?.StageName;
        Boolean winning = o.StageName == 'Closed Won' && prev != 'Closed Won';
        if (winning && !o.HasOpportunityLineItem) {
            o.addError('Add at least one product before closing this deal.');
        }
    }
}`,f:'If they ban that field, use one aggregate query on OpportunityLineItem and check which Ids are missing. A validation rule can also do this one.'},
{p:'guard',o:'Account',e:'bu',l:1,q:'Only users with the title Manager can change the Rating on an Account.',
 c:'restrictRating(Trigger.new, Trigger.oldMap)',s:['Block, so before update','Check that the field changed first','One query for the user, outside the loop'],
 x:`public static void restrictRating(List<Account> newList, Map<Id, Account> oldMap) {
    List<Account> changed = new List<Account>();
    for (Account a : newList) {
        if (a.Rating != oldMap.get(a.Id).Rating) changed.add(a);
    }
    if (changed.isEmpty()) return;
    User me = [SELECT Title FROM User WHERE Id = :UserInfo.getUserId()];
    if (me.Title == 'Manager') return;
    for (Account a : changed) a.Rating.addError('Only managers can change Rating.');
}`,f:'Better design: a custom permission with FeatureManagement.checkPermission. Titles and profile names change, and permissions can be assigned.'},
{p:'guard',o:'Contact',e:'bi bu',l:1,q:'Do not allow a Contact to be saved without an Account.',
 c:'requireAccount(Trigger.new)',s:['Block, so a before trigger','addError on the AccountId field'],
 x:`public static void requireAccount(List<Contact> newList) {
    for (Contact c : newList) {
        if (c.AccountId == null) c.AccountId.addError('Select an Account.');
    }
}`,f:'Mention that a validation rule or a required field is the right tool here. The interviewer often wants to hear that.'},
{p:'guard',o:'Lead',e:'bu',l:2,q:'Prevent some profiles from converting Leads.',
 c:'restrictConversion(Trigger.new, Trigger.oldMap)',s:['Conversion is an update where IsConverted becomes true','So before update, transition check, addError'],
 x:`public static void restrictConversion(List<Lead> newList, Map<Id, Lead> oldMap) {
    if (FeatureManagement.checkPermission('Convert_Leads')) return;
    for (Lead l : newList) {
        if (l.IsConverted && !oldMap.get(l.Id).IsConverted) {
            l.addError('You do not have permission to convert Leads.');
        }
    }
}`,f:'Lead triggers run on conversion only when "Require Validation for Converted Leads" is on in Lead Settings.'},
{p:'guard',o:'Opportunity',e:'bu',l:2,q:'Do not let the Stage move backwards.',
 c:'blockBackward(Trigger.new, Trigger.oldMap)',s:['Block, so before update','Picklist order comes from Schema describe','Compare the new index with the old index'],
 x:`public static void blockBackward(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    Map<String, Integer> rank = new Map<String, Integer>();
    for (Schema.PicklistEntry pe : Opportunity.StageName.getDescribe().getPicklistValues()) {
        rank.put(pe.getValue(), rank.size());
    }
    for (Opportunity o : newList) {
        Integer now = rank.get(o.StageName);
        Integer was = rank.get(oldMap.get(o.Id).StageName);
        if (now != null && was != null && now < was) {
            o.StageName.addError('Stage cannot move back.');
        }
    }
}`,f:'Describe calls do not use SOQL. An inactive stage is missing from the map, which is why the null checks are there.'},
{p:'guard',o:'Booking__c',e:'ai au',l:3,q:'Prevent two bookings for the same room from overlapping.',
 c:'blockOverlap(Trigger.new)',s:['Overlap rule: startA < endB AND endA > startB','Run in AFTER, so one query sees both old rows and this batch','Limit the query to the rooms and the time window','Group by room, compare, addError'],
 x:`public static void blockOverlap(List<Booking__c> newList) {
    Set<Id> rooms = new Set<Id>();
    Datetime minStart, maxEnd;
    for (Booking__c b : newList) {
        rooms.add(b.Room__c);
        if (minStart == null || b.Start__c < minStart) minStart = b.Start__c;
        if (maxEnd == null || b.End__c > maxEnd) maxEnd = b.End__c;
    }
    Map<Id, List<Booking__c>> byRoom = new Map<Id, List<Booking__c>>();
    for (Booking__c b : [SELECT Id, Room__c, Start__c, End__c FROM Booking__c
                         WHERE Room__c IN :rooms AND Start__c < :maxEnd AND End__c > :minStart]) {
        if (!byRoom.containsKey(b.Room__c)) byRoom.put(b.Room__c, new List<Booking__c>());
        byRoom.get(b.Room__c).add(b);
    }
    for (Booking__c b : newList) {
        for (Booking__c other : byRoom.get(b.Room__c) ?? new List<Booking__c>()) {
            if (other.Id != b.Id && b.Start__c < other.End__c && b.End__c > other.Start__c) {
                b.addError('This room is already booked for that time.');
                break;
            }
        }
    }
}`,f:'Two users saving at the same moment can still both pass. To close that gap, lock the Room rows with FOR UPDATE first.'},
{p:'guard',o:'OpportunityLineItem',e:'bi',l:2,q:'The product family of a line item must match the Product Type on the Opportunity.',
 c:'matchFamily(Trigger.new)',s:['Block, so before insert','Two parents are needed: Opportunity and Product2','Two Sets, two queries, two Maps, then compare'],
 x:`public static void matchFamily(List<OpportunityLineItem> newList) {
    Set<Id> oppIds = new Set<Id>();
    Set<Id> prodIds = new Set<Id>();
    for (OpportunityLineItem li : newList) {
        oppIds.add(li.OpportunityId);
        prodIds.add(li.Product2Id);
    }
    Map<Id, Opportunity> opps = new Map<Id, Opportunity>(
        [SELECT Id, Product_Type__c FROM Opportunity WHERE Id IN :oppIds]);
    Map<Id, Product2> prods = new Map<Id, Product2>(
        [SELECT Id, Family FROM Product2 WHERE Id IN :prodIds]);
    for (OpportunityLineItem li : newList) {
        if (opps.get(li.OpportunityId)?.Product_Type__c != prods.get(li.Product2Id)?.Family) {
            li.addError('Product family does not match the Opportunity type.');
        }
    }
}`,f:'If callers insert with only PricebookEntryId, Product2Id may be blank in before insert. Then query PricebookEntry and read Product2.Family from it.'},
{p:'guard',o:'Opportunity',e:'ai au un',l:3,q:'An Account can have at most 5 open Opportunities.',
 c:'capOpenOpps(Trigger.new, Trigger.oldMap)',s:['Validate in AFTER, so the database count includes this batch','Collect Accounts gaining an open Opportunity','One aggregate count, then addError on the new ones if above 5'],
 x:`public static void capOpenOpps(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    Map<Id, List<Opportunity>> gained = new Map<Id, List<Opportunity>>();
    for (Opportunity o : newList) {
        Opportunity prev = oldMap?.get(o.Id);
        Boolean alreadyCounted = prev != null && !prev.IsClosed && prev.AccountId == o.AccountId;
        if (o.IsClosed || o.AccountId == null || alreadyCounted) continue;
        if (!gained.containsKey(o.AccountId)) gained.put(o.AccountId, new List<Opportunity>());
        gained.get(o.AccountId).add(o);
    }
    if (gained.isEmpty()) return;
    for (AggregateResult ar : [SELECT AccountId pid, COUNT(Id) cnt FROM Opportunity
                               WHERE AccountId IN :gained.keySet() AND IsClosed = false
                               GROUP BY AccountId HAVING COUNT(Id) > 5]) {
        for (Opportunity o : gained.get((Id) ar.get('pid'))) {
            o.addError('This Account already has 5 open Opportunities.');
        }
    }
}`,f:'In a before trigger you must add the batch count to the database count yourself. The after version avoids that, and addError still rolls the record back.'},
{p:'guard',o:'Quote',e:'bi bu',l:2,q:'Block a discount above the limit set for the user’s profile. Admins must be able to change the limits.',
 c:'checkDiscount(Trigger.new)',s:['Block, so a before trigger','Limits that admins change live in Custom Metadata','getAll reads them without using a SOQL query'],
 x:`public static void checkDiscount(List<Quote> newList) {
    Decimal maxPct = 0;
    for (Discount_Limit__mdt d : Discount_Limit__mdt.getAll().values()) {
        if (d.Profile_Id__c == UserInfo.getProfileId()) maxPct = d.Max_Percent__c;
    }
    for (Quote q : newList) {
        if (q.Requested_Discount__c > maxPct) {
            q.Requested_Discount__c.addError('Your limit is ' + maxPct + '%.');
        }
    }
}`,f:'Never hard-code the limit or an Id. Profile Ids differ across orgs unless copied by sandbox, so a role or custom permission name is a safer key.'},
{p:'guard',o:'Case',e:'bu',l:2,q:'A parent Case cannot be closed while any child Case is open.',
 c:'blockParentClose(Trigger.newMap, Trigger.oldMap)',s:['Block, so before update','Collect Cases moving to Closed','Query open children by ParentId and addError on the parent'],
 x:`public static void blockParentClose(Map<Id, Case> newMap, Map<Id, Case> oldMap) {
    Set<Id> closing = new Set<Id>();
    for (Case c : newMap.values()) {
        if (c.Status == 'Closed' && oldMap.get(c.Id).Status != 'Closed') closing.add(c.Id);
    }
    if (closing.isEmpty()) return;
    for (AggregateResult ar : [SELECT ParentId pid, COUNT(Id) cnt FROM Case
                               WHERE ParentId IN :closing AND IsClosed = false
                               GROUP BY ParentId]) {
        newMap.get((Id) ar.get('pid')).addError(ar.get('cnt') + ' child Cases are still open.');
    }
}`,f:'If the parent and its children are closed in one batch, the query still sees the children as open. Moving the check to after update fixes that.'},

{p:'lookup',o:'Opportunity',e:'bi bu',l:1,q:'Copy the Account’s Industry onto the Opportunity.',
 c:'copyIndustry(Trigger.new, Trigger.oldMap)',s:['Parent value needed on the child, so a before trigger','Collect AccountIds, one query, Map','On update, only when AccountId changed'],
 x:`public static void copyIndustry(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    Set<Id> accIds = new Set<Id>();
    List<Opportunity> work = new List<Opportunity>();
    for (Opportunity o : newList) {
        if (oldMap == null || o.AccountId != oldMap.get(o.Id).AccountId) {
            work.add(o);
            if (o.AccountId != null) accIds.add(o.AccountId);
        }
    }
    if (work.isEmpty()) return;
    Map<Id, Account> accs = new Map<Id, Account>(
        [SELECT Id, Industry FROM Account WHERE Id IN :accIds]);
    for (Opportunity o : work) o.Industry__c = accs.get(o.AccountId)?.Industry;
}`,f:'"What if the Account’s Industry changes later?" That needs a second trigger on Account (push down). Or use a cross-object formula, which is always current.'},
{p:'lookup',o:'Case',e:'bi',l:2,q:'If a Case has an Account but no Contact, set the Account’s most recent primary Contact.',
 c:'defaultContact(Trigger.new)',s:['Same record gets a value from a related one, so before insert','Collect AccountIds where ContactId is blank','Query primary Contacts oldest first, so the newest wins in the Map'],
 x:`public static void defaultContact(List<Case> newList) {
    Set<Id> accIds = new Set<Id>();
    for (Case c : newList) {
        if (c.ContactId == null && c.AccountId != null) accIds.add(c.AccountId);
    }
    if (accIds.isEmpty()) return;
    Map<Id, Id> primary = new Map<Id, Id>();
    for (Contact con : [SELECT Id, AccountId FROM Contact
                        WHERE AccountId IN :accIds AND Is_Primary__c = true
                        ORDER BY CreatedDate ASC]) {
        primary.put(con.AccountId, con.Id);   // later rows overwrite earlier ones
    }
    for (Case c : newList) {
        if (c.ContactId == null) c.ContactId = primary.get(c.AccountId);
    }
}`,f:'Sorting ascending and letting put overwrite is a neat way to get "latest per parent" with one query.'},
{p:'lookup',o:'Lead',e:'bi',l:2,q:'When a Lead arrives, link it to an existing Contact with the same email.',
 c:'matchContact(Trigger.new)',s:['Same record, so before insert','Collect emails, query Contacts, Map by lower-case email','Stamp the lookup'],
 x:`public static void matchContact(List<Lead> newList) {
    Set<String> emails = new Set<String>();
    for (Lead l : newList) if (l.Email != null) emails.add(l.Email);
    if (emails.isEmpty()) return;
    Map<String, Id> byEmail = new Map<String, Id>();
    for (Contact c : [SELECT Id, Email FROM Contact WHERE Email IN :emails]) {
        byEmail.put(c.Email.toLowerCase(), c.Id);
    }
    for (Lead l : newList) {
        if (l.Email != null) l.Existing_Contact__c = byEmail.get(l.Email.toLowerCase());
    }
}`,f:'SOQL compares text without case. Map keys are case-sensitive. That is why you must lower-case both sides.'},
{p:'lookup',o:'Opportunity',e:'bi bu',l:2,q:'Put the owner’s manager on the Opportunity whenever the owner changes.',
 c:'setManager(Trigger.new, Trigger.oldMap)',s:['Same pattern, but the parent is User','Collect OwnerIds that are new or changed','Query User.ManagerId into a Map and stamp'],
 x:`public static void setManager(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    Set<Id> owners = new Set<Id>();
    for (Opportunity o : newList) {
        if (oldMap == null || o.OwnerId != oldMap.get(o.Id).OwnerId) owners.add(o.OwnerId);
    }
    if (owners.isEmpty()) return;
    Map<Id, User> users = new Map<Id, User>(
        [SELECT Id, ManagerId FROM User WHERE Id IN :owners]);
    for (Opportunity o : newList) {
        if (users.containsKey(o.OwnerId)) o.Owner_Manager__c = users.get(o.OwnerId).ManagerId;
    }
}`,f:'For Case or Lead the owner may be a Queue. Check o.OwnerId.getSobjectType() == User.SObjectType first.'},
{p:'lookup',o:'Lead',e:'bi',l:3,q:'Assign new web Leads to sales users in a round robin.',
 c:'roundRobin(Trigger.new)',s:['Owner is on the same record, so before insert','Users come from a Queue, ordered','A counter record locked with FOR UPDATE keeps the turn','Owner = users[counter mod size], then save the counter'],
 x:`public static void roundRobin(List<Lead> newList) {
    List<Lead> web = new List<Lead>();
    for (Lead l : newList) if (l.LeadSource == 'Web') web.add(l);
    if (web.isEmpty()) return;
    List<GroupMember> team = [SELECT UserOrGroupId FROM GroupMember
        WHERE Group.DeveloperName = 'Web_Leads' AND Group.Type = 'Queue'
        ORDER BY UserOrGroupId];
    if (team.isEmpty()) return;
    Round_Robin__c counter = [SELECT Id, Next__c FROM Round_Robin__c
        WHERE Name = 'Web_Leads' LIMIT 1 FOR UPDATE];
    Integer turn = counter.Next__c.intValue();
    for (Lead l : web) {
        l.OwnerId = team[Math.mod(turn, team.size())].UserOrGroupId;
        turn++;
    }
    counter.Next__c = Math.mod(turn, team.size());
    update counter;
}`,f:'FOR UPDATE stops two transactions from taking the same turn. Assignment rules run after triggers, so an active rule can overwrite the owner.'},

{p:'spawn',o:'Account',e:'ai',l:1,w:'Accenture, Capgemini',q:'When an Account is created, create a Contact with the Account’s name and phone.',
 c:'createContact(Trigger.new)',s:['The Contact needs the Account Id, so after insert','Build a list, insert once'],
 x:`public static void createContact(List<Account> newList) {
    List<Contact> cons = new List<Contact>();
    for (Account a : newList) {
        cons.add(new Contact(LastName = a.Name, Phone = a.Phone, AccountId = a.Id));
    }
    insert cons;
}`,f:'Capgemini’s version adds a filter: only when Industry is Banking. Follow-up: store that Contact on the Account. Trigger.new is read-only, so update a new Account(Id = ..., Client_Contact__c = ...).'},
{p:'spawn',o:'Account',e:'ai',l:2,w:'Deloitte',q:'Create as many Contacts as the value in Number of Locations.',
 c:'createLocationContacts(Trigger.new)',s:['After insert, because children need the Id','Inner loop up to the number','One insert after both loops'],
 x:`public static void createLocationContacts(List<Account> newList) {
    List<Contact> cons = new List<Contact>();
    for (Account a : newList) {
        Integer n = (a.Number_of_Locations__c ?? 0).intValue();
        for (Integer i = 1; i <= n; i++) {
            cons.add(new Contact(LastName = a.Name + ' ' + i, AccountId = a.Id));
        }
    }
    insert cons;
}`,f:'"What if it is updated from 3 to 5?" In after update, create new minus old. Also: 200 Accounts with 60 each is 12,000 rows, above the 10,000 DML row limit, so cap it or go async.'},
{p:'spawn',o:'Opportunity',e:'ai au',l:2,q:'When an Opportunity is Closed Won, create a Contract. Its length comes from the subscription term.',
 c:'createContracts(Trigger.new, Trigger.oldMap)',s:['New record, so after','Transition into won, on insert or update','Build list, insert once'],
 x:`public static void createContracts(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    List<Contract> contracts = new List<Contract>();
    for (Opportunity o : newList) {
        Boolean wasWon = oldMap != null && oldMap.get(o.Id).IsWon;
        if (o.IsWon && !wasWon && o.AccountId != null) {
            contracts.add(new Contract(
                AccountId = o.AccountId,
                StartDate = o.CloseDate,
                ContractTerm = (o.Term_Months__c ?? 12).intValue(),
                Opportunity__c = o.Id,
                Status = 'Draft'));
        }
    }
    if (!contracts.isEmpty()) insert contracts;
}`,f:'"The deal is reopened and won again?" You would get a second Contract. Query existing Contracts by Opportunity__c, or upsert on an external Id.'},
{p:'spawn',o:'Opportunity',e:'au',l:2,w:'Capgemini',q:'When the Stage changes, create a follow-up Task for the owner. If one is already open, update it.',
 c:'followUp(Trigger.newMap, Trigger.oldMap)',s:['Related record, so after update','Collect Opportunities whose stage changed','Query open follow-ups into a Map by WhatId','Reuse or create, then one upsert'],
 x:`public static void followUp(Map<Id, Opportunity> newMap, Map<Id, Opportunity> oldMap) {
    Set<Id> changed = new Set<Id>();
    for (Opportunity o : newMap.values()) {
        if (o.StageName != oldMap.get(o.Id).StageName) changed.add(o.Id);
    }
    if (changed.isEmpty()) return;
    Map<Id, Task> openTasks = new Map<Id, Task>();
    for (Task t : [SELECT Id, WhatId FROM Task WHERE WhatId IN :changed
                   AND Subject = 'Stage follow-up' AND IsClosed = false]) {
        openTasks.put(t.WhatId, t);
    }
    List<Task> tasks = new List<Task>();
    for (Id oppId : changed) {
        Task t = openTasks.get(oppId) ?? new Task(WhatId = oppId, Subject = 'Stage follow-up');
        t.OwnerId = newMap.get(oppId).OwnerId;
        t.ActivityDate = Date.today().addDays(3);
        tasks.add(t);
    }
    upsert tasks;
}`,f:'The check here is the owner. Without OwnerId, the Task goes to whoever edited the record.'},
{p:'spawn',o:'Opportunity',e:'bi ai',l:2,full:1,q:'Add a default product line to every new Opportunity.',
 s:['The line needs the Opportunity Id, so after insert','A pricebook must be set first, so stamp it in before insert','Query the PricebookEntry once, build lines, insert once'],
 x:`trigger OpportunityTrigger on Opportunity (before insert, after insert) {
    if (Trigger.isBefore) OpportunityHandler.setPricebook(Trigger.new);
    else OpportunityHandler.addDefaultLine(Trigger.new);
}

public without sharing class OpportunityHandler {
    public static void setPricebook(List<Opportunity> newList) {
        List<Pricebook2> std = [SELECT Id FROM Pricebook2 WHERE IsStandard = true LIMIT 1];
        if (std.isEmpty()) return;
        for (Opportunity o : newList) {
            if (o.Pricebook2Id == null) o.Pricebook2Id = std[0].Id;
        }
    }
    public static void addDefaultLine(List<Opportunity> newList) {
        Set<Id> books = new Set<Id>();
        for (Opportunity o : newList) books.add(o.Pricebook2Id);
        Map<Id, PricebookEntry> byBook = new Map<Id, PricebookEntry>();
        for (PricebookEntry pbe : [SELECT Id, UnitPrice, Pricebook2Id FROM PricebookEntry
                WHERE Pricebook2Id IN :books AND Product2.ProductCode = 'DEFAULT' AND IsActive = true]) {
            byBook.put(pbe.Pricebook2Id, pbe);
        }
        List<OpportunityLineItem> lines = new List<OpportunityLineItem>();
        for (Opportunity o : newList) {
            PricebookEntry pbe = byBook.get(o.Pricebook2Id);
            if (pbe != null) {
                lines.add(new OpportunityLineItem(OpportunityId = o.Id, PricebookEntryId = pbe.Id,
                    Quantity = 1, UnitPrice = pbe.UnitPrice));
            }
        }
        insert lines;
    }
}`,f:'In tests, use Test.getStandardPricebookId(). The standard pricebook is not visible to a query in a test.'},
{p:'spawn',o:'Opportunity',e:'ai au',l:3,q:'When an Opportunity is won, copy its products to Assets without creating duplicates.',
 c:'createAssets(Trigger.new, Trigger.oldMap)',s:['After, on the transition to won','One query for all line items','Upsert on an external Id that holds the line Id, so reruns are safe'],
 x:`public static void createAssets(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    Set<Id> won = new Set<Id>();
    for (Opportunity o : newList) {
        Boolean wasWon = oldMap != null && oldMap.get(o.Id).IsWon;
        if (o.IsWon && !wasWon) won.add(o.Id);
    }
    if (won.isEmpty()) return;
    List<Asset> assets = new List<Asset>();
    for (OpportunityLineItem li : [SELECT Id, Product2Id, Product2.Name, Quantity,
                                          Opportunity.AccountId
                                   FROM OpportunityLineItem WHERE OpportunityId IN :won]) {
        if (li.Opportunity.AccountId == null) continue;
        assets.add(new Asset(Name = li.Product2.Name, AccountId = li.Opportunity.AccountId,
            Product2Id = li.Product2Id, Quantity = li.Quantity, Source_Line_Id__c = li.Id));
    }
    upsert assets Source_Line_Id__c;
}`,f:'Say the word "idempotent". Upsert on an external Id gives the same result whether it runs once or five times.'},
{p:'spawn',o:'Opportunity',e:'ai',l:3,q:'When an Opportunity is cloned, copy its line items too.',
 c:'cloneLines(Trigger.new)',s:['Children need the new Id, so after insert','isClone and getCloneSourceId give the original','Map source to clones, query source lines, clone each'],
 x:`public static void cloneLines(List<Opportunity> newList) {
    Map<Id, List<Id>> clonesBySource = new Map<Id, List<Id>>();
    for (Opportunity o : newList) {
        Id src = o.isClone() ? o.getCloneSourceId() : null;
        if (src == null) continue;
        if (!clonesBySource.containsKey(src)) clonesBySource.put(src, new List<Id>());
        clonesBySource.get(src).add(o.Id);
    }
    if (clonesBySource.isEmpty()) return;
    List<OpportunityLineItem> lines = new List<OpportunityLineItem>();
    for (OpportunityLineItem li : [SELECT OpportunityId, PricebookEntryId, Quantity, UnitPrice, Description
                                   FROM OpportunityLineItem
                                   WHERE OpportunityId IN :clonesBySource.keySet()]) {
        for (Id cloneId : clonesBySource.get(li.OpportunityId)) {
            lines.add(new OpportunityLineItem(OpportunityId = cloneId,
                PricebookEntryId = li.PricebookEntryId, Quantity = li.Quantity,
                UnitPrice = li.UnitPrice, Description = li.Description));
        }
    }
    insert lines;
}`,f:'The standard "Clone with Products" button already copies lines, so this would double them. Ask which button they use, or add a Copy_Lines__c flag.'},
{p:'spawn',o:'Loan__c',e:'au',l:3,q:'When a Loan is approved, create one EMI record for each month of its tenure.',
 c:'createSchedule(Trigger.new, Trigger.oldMap)',s:['Children on a transition, so after update','Inner loop from 1 to tenure, using addMonths','Put the rounding difference on the last one'],
 x:`public static void createSchedule(List<Loan__c> newList, Map<Id, Loan__c> oldMap) {
    List<EMI__c> emis = new List<EMI__c>();
    for (Loan__c ln : newList) {
        if (ln.Status__c != 'Approved' || oldMap.get(ln.Id).Status__c == 'Approved') continue;
        Integer n = (ln.Tenure_Months__c ?? 0).intValue();
        if (n == 0) continue;
        Decimal each = (ln.Amount__c / n).setScale(2, RoundingMode.DOWN);
        for (Integer i = 1; i <= n; i++) {
            Decimal due = (i == n) ? ln.Amount__c - each * (n - 1) : each;
            emis.add(new EMI__c(Loan__c = ln.Id, Number__c = i, Amount__c = due,
                Due_Date__c = ln.Start_Date__c.addMonths(i)));
        }
    }
    insert emis;
}`,f:'200 loans of 60 months is 12,000 rows, above the 10,000 row limit. Move it to a Queueable or Batch when emis is large.'},
{p:'spawn',o:'Opportunity',e:'au',l:3,q:'Log every change to a set of fields that admins can choose.',
 c:'audit(Trigger.new, Trigger.oldMap)',s:['A log is a new record, so after update','Field list comes from a Field Set','Dynamic get on old and new, compare, collect logs'],
 x:`public static void audit(List<Opportunity> newList, Map<Id, Opportunity> oldMap) {
    List<Schema.FieldSetMember> fields =
        SObjectType.Opportunity.fieldSets.Audit_Fields.getFields();
    List<Audit_Log__c> logs = new List<Audit_Log__c>();
    for (Opportunity o : newList) {
        Opportunity prev = oldMap.get(o.Id);
        for (Schema.FieldSetMember f : fields) {
            Object was = prev.get(f.getFieldPath());
            Object now = o.get(f.getFieldPath());
            if (was != now) {
                logs.add(new Audit_Log__c(Record_Id__c = o.Id, Field__c = f.getFieldPath(),
                    Old_Value__c = String.valueOf(was), New_Value__c = String.valueOf(now),
                    Changed_By__c = UserInfo.getUserId()));
            }
        }
    }
    if (!logs.isEmpty()) insert logs;
}`,f:'Standard field history tracking covers up to 20 fields per object. Build this only when you need more fields or your own reporting.'},
{p:'spawn',o:'Lead',e:'ai',l:2,q:'Create a duplicate Lead for every new Lead, without an endless loop.',
 c:'duplicate(Trigger.new)',s:['New record of the same object, so the trigger fires itself','Mark the copy with a flag field','Skip records that carry the flag'],
 x:`public static void duplicate(List<Lead> newList) {
    List<Lead> copies = new List<Lead>();
    for (Lead l : newList) {
        if (l.Is_Copy__c) continue;      // the copy stops here
        Lead twin = l.clone(false, true, false, false);
        twin.Is_Copy__c = true;
        copies.add(twin);
    }
    if (!copies.isEmpty()) insert copies;
}`,f:'A static Boolean works for one Lead and fails for 500, because the second chunk of 200 is skipped. The flag on the record works for any volume.'}
];
