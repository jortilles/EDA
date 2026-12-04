import { Request, Response, NextFunction } from 'express';
import { HttpException } from '../module/global/model/index';
import Group from '../module/admin/groups/model/group.model';
import _ = require('lodash');



/**
 * Only users in a group with the EDA_ADMIN_ROLE role. Unlike roleGuard, datasource creators are not allowed.
 * Use it for administration tasks such as creating users.
 */
export const adminGuard = async function (req: Request, res: Response, next: NextFunction) {
    try {
        const userID = req.user?._id;
        if (_.isNil(userID)) {
            return next(new HttpException(403, 'Role required'));
        }
        const groups = await Group.find({ users: { $in: userID } }).exec();
        if (!groups.some(g => g.role === 'EDA_ADMIN_ROLE')) {
            return next(new HttpException(403, 'You must be admin to access here'));
        }
        next();
    } catch (err) {
        next(err);
    }
};

export const roleGuard = async function (req: Request, res: Response, next: NextFunction) {

    let userID = req.user._id;
    if ( !_.isNil(userID) ) {
        const groups = await Group.find({users: {$in: userID}}).exec();
        const isAdmin = groups.filter(g => g.role === 'EDA_ADMIN_ROLE'  || g.name == 'EDA_DATASOURCE_CREATOR' ).length > 0;
        if (!isAdmin) {
            return next(new HttpException(403, 'You must need to be admin to acces here'));
        } else {
            next();
        }
    } else {
        return next(new HttpException(403, 'Role required'));
    }
};
